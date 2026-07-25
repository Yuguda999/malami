"""Orchestration layer: turns a request into the right model call(s).
Kept free of FastAPI so it is unit-testable by mocking `ollama_client`."""
from __future__ import annotations

import asyncio
import base64
import io
import json
import re
import socket

from . import config, prompts, tts
from . import ollama_client as oc

# ---- language detection ------------------------------------------------------

# Cheap heuristic, no model round-trip. Common Hausa function words / hooked letters.
_HAUSA_HINTS = re.compile(
    r"\b(na|da|ba|ka|ki|shi|ita|mu|su|yana|tana|suna|wannan|yaya|menene|nawa|kana|cikin|ne|ce)\b"
    r"|[ɓɗƙƴ]",
    re.IGNORECASE,
)


def detect_lang(text: str) -> str:
    """Return 'ha' if the text looks Hausa, else 'en'. Good enough to pick a direction."""
    return "ha" if _HAUSA_HINTS.search(text or "") else "en"


# ---- ask (tutor) -------------------------------------------------------------

async def ask(text: str, mode: str = "explain") -> str:
    """Question in EN or HA -> step-by-step / plain English explanation, code-switching
    into Hausa only for short clarifying asides (see prompts.CODESWITCH_RULES)."""
    user = prompts.tutor_user_prompt(text, mode)
    return await oc.chat(config.TUTOR_MODEL, prompts.TUTOR_SYSTEM, user)


# ---- translate ---------------------------------------------------------------

def _resolve_direction(text: str, direction: str) -> tuple[str, str]:
    if direction == "en2ha":
        return "en", "ha"
    if direction == "ha2en":
        return "ha", "en"
    # auto: detect source, translate to the other language.
    src = detect_lang(text)
    return src, ("en" if src == "ha" else "ha")


async def translate(text: str, direction: str = "auto") -> dict:
    src, tgt = _resolve_direction(text, direction)
    prompt = prompts.translate_prompt(text, src, tgt)
    # ha->en: dedicated TranslateGemma (clean). en->ha: Gemma tutor (reliable Boko/Latin).
    model = config.TRANSLATE_MODEL if tgt == "en" else config.TUTOR_MODEL
    out = await oc.chat(model, None, prompt)
    return {"translation": out, "src": src, "tgt": tgt, "model": model}


# ---- Hausa gloss ---------------------------------------------------------------
# One short English sentence -> the Hausa shown beside it in the UI. Topic-independent.
# The checks below are FORMAT-only (preamble? wrong script? lecture?) — on-device Gemma's
# Hausa is unreliable (more so on the 4B tier) and they cannot tell correct Hausa from
# confident nonsense.

# The model likes to answer a translation request with a lecture about the translation.
_GLOSS_PREAMBLE = re.compile(
    r"^(okay|sure|here'?s|here is|certainly|below is|translation)\b|"
    r"\b(english:|breakdown|explanation|note:)\b|\*\*",
    re.IGNORECASE,
)
_ARABIC = re.compile(r"[؀-ۿ]")  # Ajami/Arabic — Nigerian schools use Boko (Latin)
# One sentence is the whole design. Anything longer means it started explaining itself.
_GLOSS_MAX_CHARS = 220


def _clean_gloss(raw: str) -> str:
    """First non-empty line, minus any 'Hausa:' label the model re-emitted."""
    for line in (raw or "").strip().splitlines():
        line = line.strip().strip("*").strip()
        line = re.sub(r"^hausa\s*:\s*", "", line, flags=re.IGNORECASE).strip().strip('"')
        if line:
            return line
    return ""


def _gloss_is_safe(gloss: str, source_en: str) -> bool:
    """Format-only sanity checks. Deliberately NOT a vocabulary filter: whitelisting words
    would silently cap the app at whatever topics someone thought to enumerate."""
    if not gloss or len(gloss) > _GLOSS_MAX_CHARS:
        return False
    if _GLOSS_PREAMBLE.search(gloss) or _ARABIC.search(gloss):
        return False
    # A "translation" that is just the English back is not a gloss.
    return gloss.strip().lower() != source_en.strip().lower()


# Throat-clearing openers carry no content — glossing "Let's explore the concept of gravity"
# spends the one Hausa line the card has on nothing.
_FILLER_OPENER = re.compile(
    r"^(let'?s|let us|today|in this lesson|we (will|are going to)|okay|sure|first,|"
    r"here'?s|now,)\b",
    re.IGNORECASE,
)


def _gloss_source(text: str) -> str:
    """The single short English sentence to gloss — the core idea, not a whole paragraph.
    Long inputs measurably degraded output, so it's one sentence or nothing."""
    for sentence in re.split(r"(?<=[.!?])\s+", (text or "").strip()):
        s = sentence.strip()
        if len(s) < 12 or _FILLER_OPENER.match(s):
            continue
        return s if len(s) <= 160 else ""
    return ""


async def explain_hausa_stream(text: str):
    """Stream a fuller Hausa explanation of a lesson section, on the student's request.

    Separate from hausa_gloss(): that one is an automatic one-liner beside the English,
    this is opt-in and gets the whole section, so the model can re-explain the idea rather
    than track the English sentence by sentence."""
    async for piece in oc.chat_stream(
        config.TUTOR_MODEL, prompts.HAUSA_EXPLAIN_SYSTEM, prompts.hausa_explain_prompt(text)
    ):
        yield piece


async def hausa_gloss(text: str) -> str:
    """English sentence -> Hausa, or "" if the model returned something malformed."""
    text = _gloss_source(text)
    if not text:
        return ""
    try:
        raw = await oc.chat(
            config.TUTOR_MODEL, None, prompts.hausa_gloss_prompt(text), options={"temperature": 0.0}
        )
    except Exception:  # noqa: BLE001 — a gloss is an enhancement, never a failure mode
        return ""
    gloss = _clean_gloss(raw)
    return gloss if _gloss_is_safe(gloss, text) else ""


# ---- quiz --------------------------------------------------------------------

_JSON_ARRAY = re.compile(r"\[.*\]", re.DOTALL)
_JSON_OBJECT = re.compile(r"\{.*\}", re.DOTALL)


def _repair_curly_quote_close(candidate: str) -> str:
    """Gemma sometimes closes a JSON string with a typographic ” instead of a straight ",
    leaving it unterminated and failing json.loads. Only rewrite a ” right before a value
    terminator (, } ]) — one clearly standing in for a closing quote, not mid-sentence content."""
    return re.sub(r"”(\s*[,}\]])", r'"\1', candidate)


def _extract_json(raw: str, kind: str = "object"):
    """Lenient JSON extraction: models wrap JSON in prose/fences. `kind` picks whether
    we hunt for the outermost [...] or {...} block. Returns None on failure (caller decides
    the fallback) rather than raising, so a single bad generation never 500s the demo."""
    candidate = raw.strip()
    if candidate.startswith("```"):
        candidate = candidate.strip("`")
        candidate = re.sub(r"^json\s*", "", candidate, flags=re.IGNORECASE).strip()
    pattern = _JSON_ARRAY if kind == "array" else _JSON_OBJECT
    m = pattern.search(candidate)
    if m:
        candidate = m.group(0)
    try:
        return json.loads(candidate)
    except json.JSONDecodeError:
        pass
    try:
        return json.loads(_repair_curly_quote_close(candidate))
    except json.JSONDecodeError:
        return None


def _parse_quiz(raw: str) -> list[dict]:
    """Parse model output into [{q_ha, answer_ha}]. Lenient: models wrap JSON in prose/fences."""
    data = _extract_json(raw, kind="array")
    out = []
    for item in data if isinstance(data, list) else []:
        if isinstance(item, dict):
            out.append({
                "q_ha": str(item.get("q_ha", "")).strip(),
                "answer_ha": str(item.get("answer_ha", "")).strip(),
            })
    return out or [{"q_ha": raw.strip(), "answer_ha": ""}]


async def quiz(topic: str, n: int = 3, level: str = "secondary") -> list[dict]:
    user = prompts.quiz_user_prompt(topic, n, level)
    raw = await oc.chat(config.TUTOR_MODEL, prompts.QUIZ_SYSTEM, user)
    return _parse_quiz(raw)


# ---- router (agentic intent classification) -----------------------------------

_MATH_HINT = re.compile(r"[=+\-*/^]|\d")
_QUIZ_HINT = re.compile(r"\b(gwaji|quiz|practice|tambayoyi)\b", re.IGNORECASE)
_TRANSLATE_HINT = re.compile(r"\b(fassara|translate|translation)\b", re.IGNORECASE)


def _heuristic_intent(text: str) -> dict:
    """Deterministic fallback when the router model's JSON doesn't parse. This is the
    reliability net for a live demo — a glitchy generation should never break the flow."""
    if _QUIZ_HINT.search(text):
        intent = "quiz"
    elif _TRANSLATE_HINT.search(text):
        intent = "translate"
    elif _MATH_HINT.search(text):
        intent = "solve"
    else:
        intent = "explain"
    direction = None
    if intent == "translate":
        src = detect_lang(text)
        direction = "ha2en" if src == "ha" else "en2ha"
    return {"intent": intent, "topic": text.strip()[:80], "direction": direction}


def _confident_intent(text: str) -> dict | None:
    """When a hint regex fires, the intent is obvious — return it WITHOUT a model call.
    This is the main latency win: math/quiz/translate inputs skip the router round-trip
    entirely. Ambiguous plain-concept text returns None so the caller asks the model."""
    if _QUIZ_HINT.search(text) or _TRANSLATE_HINT.search(text) or _MATH_HINT.search(text):
        return _heuristic_intent(text)
    return None


async def route_intent(text: str) -> dict:
    """Gemma decides the pipeline (solve/explain/quiz/translate); falls back to a
    heuristic if the router's output isn't valid JSON."""
    user = prompts.router_user_prompt(text)
    raw = await oc.chat(config.TUTOR_MODEL, prompts.ROUTER_SYSTEM, user)
    data = _extract_json(raw, kind="object")
    if not isinstance(data, dict) or "intent" not in data:
        return _heuristic_intent(text)
    intent = data.get("intent")
    if intent not in ("solve", "explain", "quiz", "translate"):
        return _heuristic_intent(text)
    return {
        "intent": intent,
        "topic": str(data.get("topic") or text.strip()[:80]),
        "direction": data.get("direction") or None,
    }


async def route_intent_fast(text: str) -> dict:
    """Skip the model call when the intent is obvious (math/quiz/translate hints); only
    invoke Gemma's router for ambiguous concept text — cuts a round-trip where it adds nothing."""
    return _confident_intent(text) or await route_intent(text)


# ---- lesson (structured, non-chat output) --------------------------------------

# The `*_gloss_ha` fields carry the REQUIRED Hausa gloss of the English field they follow;
# everything else is English (the `_ha` suffix elsewhere is a legacy name — see prompts.py).
_LESSON_LIST_FIELDS = ("key_terms", "steps", "common_mistakes_ha", "mini_quiz")
_LESSON_FIELDS = (
    "simple_explanation_ha", "explanation_gloss_ha", "key_terms", "example_ha",
    "example_gloss_ha", "steps", "final_answer_ha", "common_mistakes_ha", "mini_quiz",
    "summary_ha", "summary_gloss_ha", "next_topic_ha",
)


def _empty_lesson(explanation: str = "") -> dict:
    """The full lesson shape with nothing filled in — so the UI never special-cases a
    parse failure, and adding a field can't leave a key missing."""
    return {
        f: ([] if f in _LESSON_LIST_FIELDS else "") for f in _LESSON_FIELDS
    } | {"simple_explanation_ha": explanation}


def _normalize_lesson(data: dict | None, raw: str) -> dict:
    if not isinstance(data, dict):
        return _empty_lesson(raw.strip())
    out: dict = {}
    for f in _LESSON_FIELDS:
        v = data.get(f)
        if f in _LESSON_LIST_FIELDS:
            out[f] = v if isinstance(v, list) else []
        else:
            out[f] = str(v).strip() if v is not None else ""
    return out


# English lesson field -> the gloss field that holds its Hausa.
_GLOSS_PAIRS = (
    ("simple_explanation_ha", "explanation_gloss_ha"),
    ("example_ha", "example_gloss_ha"),
    ("summary_ha", "summary_gloss_ha"),
)


async def _fill_glosses(card: dict) -> dict:
    """Add the Hausa gloss for each conceptual field, in parallel. Any that can't be
    produced safely stay "" and the UI simply shows English."""
    src = [(gloss_key, card.get(en_key, "")) for en_key, gloss_key in _GLOSS_PAIRS]
    todo = [(k, t) for k, t in src if t]
    if not todo:
        return card
    results = await asyncio.gather(*(hausa_gloss(t) for _, t in todo))
    for (key, _), ha in zip(todo, results):
        card[key] = ha
    return card


async def lesson(text: str, kind: str = "explain") -> dict:
    """text + kind ('solve'|'explain') -> structured LessonCard dict, Hausa glosses filled."""
    user = prompts.lesson_user_prompt(text, kind)
    raw = await oc.chat(config.TUTOR_MODEL, prompts.LESSON_SYSTEM, user)
    return await _fill_glosses(_normalize_lesson(_extract_json(raw, kind="object"), raw))


# ---- grade ----------------------------------------------------------------------

async def grade(question: str, reference: str, student_answer: str) -> dict:
    user = prompts.grade_user_prompt(question, reference, student_answer)
    raw = await oc.chat(config.TUTOR_MODEL, prompts.GRADE_SYSTEM, user)
    data = _extract_json(raw, kind="object")
    if isinstance(data, dict) and "correct" in data:
        return {
            "correct": bool(data.get("correct")),
            "feedback_ha": str(data.get("feedback_ha", "")).strip(),
        }
    # Fallback: can't confirm correctness, surface the raw text as feedback rather than fail.
    return {"correct": False, "feedback_ha": raw.strip()}


# ---- companion (top-level orchestrator) -----------------------------------------

async def companion(text: str) -> dict:
    """Single entry point: route intent, dispatch to the right worker, normalize the
    result into one common shape the frontend renders uniformly regardless of intent."""
    route = await route_intent_fast(text)
    intent = route["intent"]
    if intent == "quiz":
        questions = await quiz(route["topic"], 3)
        return {"intent": intent, "topic": route["topic"], "quiz": questions}
    if intent == "translate":
        result = await translate(text, route.get("direction") or "auto")
        return {"intent": intent, "topic": route["topic"], "translate": result}
    kind = "solve" if intent == "solve" else "explain"
    card = await lesson(text, kind)
    return {"intent": intent, "topic": route["topic"], "lesson": card}


# ---- vision ------------------------------------------------------------------

async def vision(image: bytes, prompt: str | None = None) -> str:
    """Image (textbook photo / diagram) -> English explanation with Hausa asides, one pass."""
    user = (prompt or "").strip() or prompts.VISION_DEFAULT_PROMPT
    return await oc.chat(config.TUTOR_MODEL, prompts.VISION_SYSTEM, user, images=[image])


# ---- health ------------------------------------------------------------------

def _lan_ip() -> str:
    """Best-effort LAN IP for the classroom join URL. Uses a UDP "connect" (no packets
    sent — just asks the OS which local interface would route to that address), which
    works purely on the LAN even with zero internet uplink. Falls back to localhost."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            s.connect(("10.255.255.255", 1))
            return s.getsockname()[0]
        finally:
            s.close()
    except OSError:
        return "127.0.0.1"


def join_info(port: int = 8000) -> dict:
    """Classroom LAN mode: the join URL + a QR code (generated fully offline via the
    `qrcode` package — no network call) so students scan-to-join with their own phones."""
    import qrcode  # local import: only needed in classroom mode, keeps default import light

    url = f"http://{_lan_ip()}:{port}"
    img = qrcode.make(url)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    qr_png_base64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return {"lan_url": url, "qr_png_base64": qr_png_base64}


def _valid_json_line(line: str) -> dict | None:
    """Turn one raw NDJSON line from the model into a validated dict, or None to skip it.
    Tolerates blank lines, stray ``` fences, and the curly-quote close quirk."""
    s = line.strip()
    if not s or s.startswith("```"):
        return None
    try:
        obj = json.loads(s)
    except json.JSONDecodeError:
        try:
            obj = json.loads(_repair_curly_quote_close(s))
        except json.JSONDecodeError:
            return None
    return obj if isinstance(obj, dict) else None


async def _stream_json_objects(model: str, system: str, user: str):
    """Yield each complete top-level JSON object from the model's token stream as it closes,
    so sections render progressively. Can't rely on one-object-per-line NDJSON: 4B models
    often emit a pretty-printed array inside a ```json fence instead, so a string/escape-aware
    brace-matching scanner extracts each balanced {...} regardless of wrapping or fences."""
    buf = ""
    scanned = 0        # index up to which buf has been scanned
    depth = 0          # brace nesting depth
    start = -1         # start index of the object currently being built
    in_str = False
    esc = False
    async for piece in oc.chat_stream(model, system, user):
        buf += piece
        i = scanned
        while i < len(buf):
            ch = buf[i]
            if in_str:
                if esc:
                    esc = False
                elif ch == "\\":
                    esc = True
                elif ch == '"':
                    in_str = False
            elif ch == '"':
                in_str = True
            elif ch == "{":
                if depth == 0:
                    start = i
                depth += 1
            elif ch == "}" and depth > 0:
                depth -= 1
                if depth == 0 and start != -1:
                    obj = _valid_json_line(buf[start : i + 1])
                    if obj is not None:
                        yield obj
                    start = -1
            i += 1
        scanned = i


async def companion_stream(text: str):
    """Streaming counterpart of companion(): yields section dicts as they're produced.
    First a routing dict, then per-section dicts, finally a done marker. main.py serializes
    each dict to an NDJSON line for the HTTP response."""
    route = await route_intent_fast(text)
    intent = route["intent"]
    topic = route["topic"]
    yield {"section": "intent", "intent": intent, "topic": topic}

    if intent == "quiz":
        for q in await quiz(topic, 3):
            yield {"section": "quiz", "q": q["q_ha"], "a": q["answer_ha"]}
    elif intent == "translate":
        r = await translate(text, route.get("direction") or "auto")
        yield {
            "section": "translate",
            "text": r["translation"],
            "src": r["src"],
            "tgt": r["tgt"],
            "model": r["model"],
        }
    else:
        kind = "solve" if intent == "solve" else "explain"
        user = prompts.lesson_stream_user_prompt(text, kind)
        # Collect each conceptual section's English as it streams, gloss all at the end:
        # glossing mid-stream would stall reading the model's output.
        glossable: dict[str, str] = {}
        async for obj in _stream_json_objects(config.TUTOR_MODEL, prompts.LESSON_STREAM_SYSTEM, user):
            section = obj.get("section")
            if not section:  # ignore any stray non-section object the model emits
                continue
            yield obj
            if section in ("explanation", "example", "summary"):
                piece = str(obj.get("text") or "").strip()
                if piece:
                    glossable[section] = f"{glossable.get(section, '')} {piece}".strip()
        for section, ha in zip(
            glossable, await asyncio.gather(*(hausa_gloss(t) for t in glossable.values()))
        ):
            if ha:
                yield {"section": "gloss", "for": section, "text": ha}

    yield {"section": "done"}


async def followup_stream(context: str, question: str):
    """Streamed plain-text answer to a follow-up question, given the prior lesson +
    earlier turns as context. Yields token deltas."""
    user = prompts.followup_user_prompt(context, question)
    async for piece in oc.chat_stream(config.TUTOR_MODEL, prompts.FOLLOWUP_SYSTEM, user):
        yield piece


# ---- TTS (optional YarnGPT) -----------------------------------------------------

def tts_available() -> bool:
    return tts.available()


def synthesize_tts(text: str, speaker: str | None = None, lang: str | None = None) -> bytes:
    return tts.synthesize(text, speaker, lang)


async def prewarm() -> None:
    """Fire a tiny generation so the model is resident before the first real request.
    Best-effort: swallow errors (Ollama may be down / model not pulled yet at boot)."""
    try:
        await oc.chat(config.TUTOR_MODEL, None, "Sannu")
    except Exception:  # noqa: BLE001
        pass


async def health() -> dict:
    """Report Ollama status + which required models are present. Localhost only => 'offline'."""
    try:
        installed = await oc.list_models()
        ready = [m for m in config.REQUIRED_MODELS if m in installed]
        return {
            "ollama_up": True,
            "models_ready": ready,
            "models_required": config.REQUIRED_MODELS,
            "all_ready": len(ready) == len(config.REQUIRED_MODELS),
            "offline": True,
            "classroom_mode": config.SERVE_STATIC,
            "tts_available": tts.available(),
        }
    except Exception as e:  # noqa: BLE001 - surface any connection failure to the UI
        return {
            "ollama_up": False,
            "models_ready": [],
            "models_required": config.REQUIRED_MODELS,
            "all_ready": False,
            "offline": True,
            "classroom_mode": config.SERVE_STATIC,
            "tts_available": tts.available(),
            "error": str(e),
        }
