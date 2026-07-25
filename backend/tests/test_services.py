"""Unit tests for the orchestration layer. Ollama is mocked, so these run in CI /
offline with no models installed. Covers language detection, direction resolution,
quiz JSON parsing (incl. messy output), and vision wiring."""
import asyncio
from unittest.mock import AsyncMock, patch

import pytest

from app import services


def run(coro):
    return asyncio.run(coro)


# ---- detect_lang -------------------------------------------------------------

@pytest.mark.parametrize("text,expected", [
    ("Solve 2x + 5 = 11", "en"),
    ("What is photosynthesis?", "en"),
    ("Menene photosynthesis?", "ha"),
    ("Yaya ake warware wannan?", "ha"),
    ("Ina son sanin ƙarfin nauyi", "ha"),  # hooked ƙ
])
def test_detect_lang(text, expected):
    assert services.detect_lang(text) == expected


# ---- direction resolution ----------------------------------------------------

def test_resolve_direction_explicit():
    assert services._resolve_direction("anything", "en2ha") == ("en", "ha")
    assert services._resolve_direction("anything", "ha2en") == ("ha", "en")


def test_resolve_direction_auto():
    assert services._resolve_direction("Solve for x", "auto") == ("en", "ha")
    assert services._resolve_direction("Menene wannan", "auto") == ("ha", "en")


# ---- quiz parsing ------------------------------------------------------------

def test_parse_quiz_clean_json():
    raw = '[{"q_ha": "Tambaya 1", "answer_ha": "Amsa 1"}]'
    out = services._parse_quiz(raw)
    assert out == [{"q_ha": "Tambaya 1", "answer_ha": "Amsa 1"}]


def test_parse_quiz_fenced_with_prose():
    raw = 'Ga tambayoyin:\n```json\n[{"q_ha": "T", "answer_ha": "A"}]\n```\nMun gama.'
    out = services._parse_quiz(raw)
    assert out == [{"q_ha": "T", "answer_ha": "A"}]


def test_parse_quiz_garbage_falls_back():
    out = services._parse_quiz("ba JSON ba ne kwata-kwata")
    assert len(out) == 1
    assert out[0]["q_ha"] == "ba JSON ba ne kwata-kwata"


# ---- service calls (mocked model) --------------------------------------------

def test_ask_calls_tutor_model():
    with patch("app.services.oc.chat", new=AsyncMock(return_value="Amsa da Hausa")) as m:
        out = run(services.ask("Solve 2x+5=11", "stepbystep"))
    assert out == "Amsa da Hausa"
    # tutor model + system prompt used
    args, kwargs = m.call_args
    assert args[0] == services.config.TUTOR_MODEL
    assert "malami" in args[1]  # system prompt


def test_translate_ha2en_uses_translate_model():
    # ha->en routes to dedicated TranslateGemma.
    with patch("app.services.oc.chat", new=AsyncMock(return_value="I want to study")) as m:
        out = run(services.translate("Ina son karatu", "ha2en"))
    assert out["translation"] == "I want to study"
    assert out["src"] == "ha" and out["tgt"] == "en"
    assert m.call_args[0][0] == services.config.TRANSLATE_MODEL


def test_translate_en2ha_uses_tutor_model_boko():
    # en->ha routes to the Gemma tutor model for reliable Boko (Latin) output.
    with patch("app.services.oc.chat", new=AsyncMock(return_value="Rana tana ba mu haske")) as m:
        out = run(services.translate("The sun gives us light", "en2ha"))
    assert out["src"] == "en" and out["tgt"] == "ha"
    assert m.call_args[0][0] == services.config.TUTOR_MODEL
    # prompt must forbid Ajami / demand Boko
    assert "Boko" in m.call_args[0][2]


def test_vision_passes_image_bytes():
    with patch("app.services.oc.chat", new=AsyncMock(return_value="Bayanin hoto")) as m:
        out = run(services.vision(b"\x89PNG-fake", "bayyana"))
    assert out == "Bayanin hoto"
    assert m.call_args.kwargs["images"] == [b"\x89PNG-fake"]


def test_health_reports_ready(monkeypatch):
    async def fake_list():
        return [services.config.TUTOR_MODEL, services.config.TRANSLATE_MODEL]
    monkeypatch.setattr(services.oc, "list_models", fake_list)
    h = run(services.health())
    assert h["ollama_up"] is True
    assert h["all_ready"] is True
    assert h["offline"] is True


def test_health_handles_ollama_down(monkeypatch):
    async def boom():
        raise ConnectionError("refused")
    monkeypatch.setattr(services.oc, "list_models", boom)
    h = run(services.health())
    assert h["ollama_up"] is False
    assert h["all_ready"] is False


# ---- _extract_json -------------------------------------------------------------

def test_extract_json_object_clean():
    assert services._extract_json('{"a": 1}', kind="object") == {"a": 1}


def test_extract_json_object_fenced_with_prose():
    raw = 'Ga shi:\n```json\n{"a": 1}\n```\nMun gama.'
    assert services._extract_json(raw, kind="object") == {"a": 1}


def test_extract_json_garbage_returns_none():
    assert services._extract_json("ba JSON ba ne", kind="object") is None


def test_extract_json_repairs_curly_quote_close():
    # Reproduces a real Gemma quirk: closing a JSON string with a typographic ” instead
    # of a straight ", caught via a live smoke test against the actual model.
    raw = '```json\n{"summary_ha": "Wannan shine takaitawar.”\n}\n```'
    assert services._extract_json(raw, kind="object") == {"summary_ha": "Wannan shine takaitawar."}


def test_extract_json_does_not_mangle_mid_sentence_curly_quote():
    # A ” in the middle of a sentence (not immediately before , } ]) is legitimate
    # content and must be left alone.
    raw = '{"example_ha": "Ya ce “sannu” sannan ya tafi."}'
    assert services._extract_json(raw, kind="object") == {"example_ha": 'Ya ce “sannu” sannan ya tafi.'}


# ---- _heuristic_intent ----------------------------------------------------------

@pytest.mark.parametrize("text,expected", [
    ("Solve 2x + 5 = 11", "solve"),
    ("Menene photosynthesis?", "explain"),
    ("Give me a quiz on gravity", "quiz"),
    ("Yi min gwaji kan photosynthesis", "quiz"),
    ("Fassara wannan jimla", "translate"),
])
def test_heuristic_intent(text, expected):
    assert services._heuristic_intent(text)["intent"] == expected


# ---- route_intent ----------------------------------------------------------------

def test_route_intent_uses_model_json():
    raw = '{"intent": "solve", "topic": "linear equations", "direction": null}'
    with patch("app.services.oc.chat", new=AsyncMock(return_value=raw)):
        out = run(services.route_intent("Solve 2x+5=11"))
    assert out == {"intent": "solve", "topic": "linear equations", "direction": None}


def test_route_intent_falls_back_on_bad_json():
    with patch("app.services.oc.chat", new=AsyncMock(return_value="not json at all")):
        out = run(services.route_intent("Give me a quiz on gravity"))
    assert out["intent"] == "quiz"


def test_route_intent_falls_back_on_invalid_intent_value():
    raw = '{"intent": "unknown_thing", "topic": "x"}'
    with patch("app.services.oc.chat", new=AsyncMock(return_value=raw)):
        out = run(services.route_intent("Solve 2x+5=11"))
    assert out["intent"] == "solve"  # heuristic re-derives from the math hint


# ---- lesson -----------------------------------------------------------------------

def test_lesson_parses_structured_json():
    raw = (
        '{"simple_explanation_ha": "bayani", "key_terms": [{"term_en": "gravity", '
        '"term_ha": "karfin nauyi", "meaning_ha": "..."}], "example_ha": "misali", '
        '"steps": ["1", "2"], "final_answer_ha": "x = 3", "common_mistakes_ha": ["a"], '
        '"mini_quiz": [{"q_ha": "q", "answer_ha": "a"}], "summary_ha": "takaice"}'
    )
    with patch("app.services.oc.chat", new=AsyncMock(return_value=raw)) as m:
        out = run(services.lesson("Solve 2x+5=11", "solve"))
    assert out["final_answer_ha"] == "x = 3"
    assert out["steps"] == ["1", "2"]
    assert len(out["key_terms"]) == 1
    assert m.call_args[0][0] == services.config.TUTOR_MODEL


def test_lesson_falls_back_on_bad_json():
    with patch("app.services.oc.chat", new=AsyncMock(return_value="just prose, no json")):
        out = run(services.lesson("Menene photosynthesis?", "explain"))
    assert out["simple_explanation_ha"] == "just prose, no json"
    assert out["key_terms"] == []


def test_lesson_fills_glosses_from_the_vetted_path():
    # Glosses are NOT taken from the lesson JSON — the model invents Hausa words when it
    # writes them inline. They come from services.hausa_gloss, which vets its output.
    raw = (
        '{"simple_explanation_ha": "Plants make food from light.", '
        '"example_ha": "A mango tree.", "summary_ha": "Light in, sugar out."}'
    )
    with patch("app.services.oc.chat", new=AsyncMock(return_value=raw)), \
         patch("app.services.hausa_gloss", new=AsyncMock(return_value="HA")) as g:
        out = run(services.lesson("What is photosynthesis?", "explain"))
    assert out["explanation_gloss_ha"] == "HA"
    assert out["example_gloss_ha"] == "HA"
    assert out["summary_gloss_ha"] == "HA"
    assert g.await_count == 3  # one per conceptual field, no more


def test_lesson_gloss_absent_when_unsafe():
    # A rejected gloss leaves the field empty so the card renders English only.
    raw = '{"simple_explanation_ha": "Plants make food from light."}'
    with patch("app.services.oc.chat", new=AsyncMock(return_value=raw)), \
         patch("app.services.hausa_gloss", new=AsyncMock(return_value="")):
        out = run(services.lesson("What is photosynthesis?", "explain"))
    assert out["explanation_gloss_ha"] == ""


# ---- Hausa gloss ---------------------------------------------------------------------
# Format checks only — they catch the model answering with a lecture or the wrong script.
# They deliberately do NOT judge vocabulary: a word whitelist would cap the app at a
# hardcoded topic list, so an unfamiliar subject would silently lose its Hausa entirely.

SRC = "Plants need water and sunlight."


@pytest.mark.parametrize("gloss,ok,why", [
    ("Shuke-shuke suna bukatar ruwa da hasken rana.", True, "plain Hausa sentence passes"),
    ("Ana amfani da tsarin dimokuradiyya a Najeriya.", True, "any topic passes, not just science"),
    ("Okay, here's the Hausa translation:", False, "preamble rejected"),
    ("النباتات تحتاج الماء", False, "Arabic/Ajami script rejected"),
    ("Plants need water and sunlight.", False, "echoing the English is not a gloss"),
    ("", False, "empty rejected"),
])
def test_gloss_guard(gloss, ok, why):
    assert services._gloss_is_safe(gloss, SRC) is ok, why


def test_gloss_guard_rejects_runaway_length():
    assert services._gloss_is_safe("ruwa " * 100, SRC) is False


def test_clean_gloss_strips_label_and_blank_lines():
    assert services._clean_gloss('\n\nHausa: "Shuke-shuke suna bukatar ruwa."\n') == "Shuke-shuke suna bukatar ruwa."


def test_gloss_source_takes_one_sentence():
    # Long inputs degraded output badly, so only a single sentence is glossed.
    assert services._gloss_source("Plants need water. They also need light.") == "Plants need water."
    assert services._gloss_source("x" * 300) == ""


def test_gloss_source_skips_filler_openers():
    # "Let's explore the concept of gravity." is throat-clearing; glossing it wastes the one
    # Hausa line the card has (seen in a real lesson).
    text = "Let's explore the concept of gravity. Gravity is a force that attracts two objects."
    assert services._gloss_source(text) == "Gravity is a force that attracts two objects."


def test_hausa_gloss_returns_model_output():
    with patch("app.services.oc.chat", new=AsyncMock(return_value="Shuke-shuke suna bukatar ruwa.")):
        out = run(services.hausa_gloss("Plants need water."))
    assert out == "Shuke-shuke suna bukatar ruwa."


def test_hausa_gloss_survives_model_error():
    with patch("app.services.oc.chat", new=AsyncMock(side_effect=ConnectionError("down"))):
        assert run(services.hausa_gloss("Plants need water.")) == ""


def test_lesson_shape_is_complete_even_on_fallback():
    # Every field is always present, so the frontend never has to guard a missing key.
    with patch("app.services.oc.chat", new=AsyncMock(return_value="no json here")):
        out = run(services.lesson("anything", "explain"))
    assert set(out) == set(services._LESSON_FIELDS)


# ---- grade ------------------------------------------------------------------------

def test_grade_parses_json():
    raw = '{"correct": true, "feedback_ha": "Madalla!"}'
    with patch("app.services.oc.chat", new=AsyncMock(return_value=raw)):
        out = run(services.grade("2x+5=11", "x=3", "x=3"))
    assert out == {"correct": True, "feedback_ha": "Madalla!"}


def test_grade_falls_back_on_bad_json():
    with patch("app.services.oc.chat", new=AsyncMock(return_value="hmm not sure")):
        out = run(services.grade("2x+5=11", "x=3", "x=5"))
    assert out["correct"] is False
    assert out["feedback_ha"] == "hmm not sure"


# ---- companion ----------------------------------------------------------------------

# NOTE: companion() uses route_intent_fast — inputs with a math/quiz/translate hint skip
# the model router entirely (the speed win), so these confident cases make just ONE model
# call (the worker), not two.

def test_companion_routes_to_lesson():
    # "Solve 2x+5=11" has a math hint => confident solve => only the lesson call happens.
    lesson_raw = '{"simple_explanation_ha": "e", "final_answer_ha": "x = 3"}'
    with patch("app.services.oc.chat", new=AsyncMock(return_value=lesson_raw)):
        out = run(services.companion("Solve 2x+5=11"))
    assert out["intent"] == "solve"
    assert out["lesson"]["final_answer_ha"] == "x = 3"


def test_companion_routes_to_quiz():
    # quiz keyword => confident => only the quiz call happens.
    quiz_raw = '[{"q_ha": "q1", "answer_ha": "a1"}]'
    with patch("app.services.oc.chat", new=AsyncMock(return_value=quiz_raw)):
        out = run(services.companion("Give me a quiz on photosynthesis"))
    assert out["intent"] == "quiz"
    assert out["quiz"] == [{"q_ha": "q1", "answer_ha": "a1"}]


# ---- route_intent_fast (heuristic-first, skips model when confident) --------------

def test_route_intent_fast_skips_model_for_math():
    # Math hint => confident => NO model round-trip.
    with patch("app.services.oc.chat", new=AsyncMock()) as m:
        out = run(services.route_intent_fast("Solve 2x + 5 = 11"))
    assert out["intent"] == "solve"
    m.assert_not_called()


def test_route_intent_fast_skips_model_for_quiz_keyword():
    with patch("app.services.oc.chat", new=AsyncMock()) as m:
        out = run(services.route_intent_fast("Give me a quiz on gravity"))
    assert out["intent"] == "quiz"
    m.assert_not_called()


def test_route_intent_fast_calls_model_when_ambiguous():
    # Plain concept text, no hints => ask the model router.
    raw = '{"intent": "explain", "topic": "volcanoes", "direction": null}'
    with patch("app.services.oc.chat", new=AsyncMock(return_value=raw)) as m:
        out = run(services.route_intent_fast("Tell me about volcanoes"))
    assert out["intent"] == "explain"
    m.assert_called_once()


# ---- streaming helpers ------------------------------------------------------------

def _async_stream(chunks):
    async def gen(*_a, **_k):
        for c in chunks:
            yield c
    return gen


def test_valid_json_line():
    assert services._valid_json_line('{"section":"step","text":"a"}') == {"section": "step", "text": "a"}
    assert services._valid_json_line("") is None
    assert services._valid_json_line("```json") is None
    assert services._valid_json_line("not json") is None
    assert services._valid_json_line('[1,2]') is None  # arrays rejected, we want objects


def test_stream_json_objects_reassembles_split_tokens():
    # Model emits tokens that split objects mid-way — the scanner must reassemble.
    chunks = ['{"section":"expl', 'anation","text":"hi"}\n{"section":', '"answer","text":"x=3"}']
    with patch("app.services.oc.chat_stream", new=_async_stream(chunks)):
        async def collect():
            return [o async for o in services._stream_json_objects("m", "sys", "usr")]
        out = run(collect())
    assert out == [
        {"section": "explanation", "text": "hi"},
        {"section": "answer", "text": "x=3"},
    ]


def test_stream_json_objects_harvests_from_pretty_printed_array():
    # The real-world 4B failure mode: a pretty-printed JSON array in a ```json fence,
    # NOT NDJSON. The brace-matcher must still pull each object out progressively.
    raw = (
        '```json\n[\n'
        '  {\n    "section": "explanation",\n    "text": "e"\n  },\n'
        '  {\n    "section": "step",\n    "text": "1. a"\n  },\n'
        '  {\n    "section": "answer",\n    "text": "x = 3"\n  }\n'
        ']\n```'
    )
    # split into arbitrary chunks to simulate token streaming
    chunks = [raw[i : i + 7] for i in range(0, len(raw), 7)]
    with patch("app.services.oc.chat_stream", new=_async_stream(chunks)):
        async def collect():
            return [o async for o in services._stream_json_objects("m", "sys", "usr")]
        out = run(collect())
    assert out == [
        {"section": "explanation", "text": "e"},
        {"section": "step", "text": "1. a"},
        {"section": "answer", "text": "x = 3"},
    ]


def test_stream_json_objects_respects_braces_in_strings():
    # A brace inside a string value must not fool the depth counter.
    chunks = ['{"section":"explanation","text":"use {} carefully"}']
    with patch("app.services.oc.chat_stream", new=_async_stream(chunks)):
        async def collect():
            return [o async for o in services._stream_json_objects("m", "sys", "usr")]
        out = run(collect())
    assert out == [{"section": "explanation", "text": "use {} carefully"}]


def test_companion_stream_solve_path():
    # math => confident route (no model router call) => streams lesson NDJSON lines.
    chunks = ['{"section":"explanation","text":"e"}\n', '{"section":"answer","text":"x = 3"}\n']
    with patch("app.services.oc.chat_stream", new=_async_stream(chunks)), \
         patch("app.services.hausa_gloss", new=AsyncMock(return_value="")):
        async def collect():
            return [o async for o in services.companion_stream("Solve 2x+5=11")]
        out = run(collect())
    assert out[0] == {"section": "intent", "intent": "solve", "topic": "Solve 2x+5=11"}
    assert {"section": "answer", "text": "x = 3"} in out
    assert out[-1] == {"section": "done"}


def test_companion_stream_emits_gloss_after_the_english():
    # The Hausa arrives as its own section once the English sections have streamed, so the
    # card renders in English immediately and fills in Hausa a moment later.
    chunks = ['{"section":"explanation","text":"Plants make food."}\n']
    router = '{"intent": "explain", "topic": "photosynthesis", "direction": null}'
    with patch("app.services.oc.chat", new=AsyncMock(return_value=router)), \
         patch("app.services.oc.chat_stream", new=_async_stream(chunks)), \
         patch("app.services.hausa_gloss", new=AsyncMock(return_value="Shuke-shuke suna samar da abinci.")):
        async def collect():
            return [o async for o in services.companion_stream("What is photosynthesis?")]
        out = run(collect())
    gloss = [o for o in out if o.get("section") == "gloss"]
    assert gloss == [{"section": "gloss", "for": "explanation", "text": "Shuke-shuke suna samar da abinci."}]
    assert out.index(gloss[0]) > 1  # after the English explanation


def test_companion_stream_omits_gloss_when_unavailable():
    chunks = ['{"section":"explanation","text":"Plants make food."}\n']
    router = '{"intent": "explain", "topic": "photosynthesis", "direction": null}'
    with patch("app.services.oc.chat", new=AsyncMock(return_value=router)), \
         patch("app.services.oc.chat_stream", new=_async_stream(chunks)), \
         patch("app.services.hausa_gloss", new=AsyncMock(return_value="")):
        async def collect():
            return [o async for o in services.companion_stream("What is photosynthesis?")]
        out = run(collect())
    assert not [o for o in out if o.get("section") == "gloss"]


def test_companion_stream_quiz_path():
    quiz_raw = '[{"q_ha": "q1", "answer_ha": "a1"}]'
    with patch("app.services.oc.chat", new=AsyncMock(return_value=quiz_raw)):
        async def collect():
            return [o async for o in services.companion_stream("Give me a quiz on gravity")]
        out = run(collect())
    assert out[0]["intent"] == "quiz"
    assert {"section": "quiz", "q": "q1", "a": "a1"} in out
    assert out[-1] == {"section": "done"}


# ---- optional TTS (YarnGPT) guard ------------------------------------------------

def test_tts_unavailable_when_weights_missing(monkeypatch):
    # Deterministic regardless of whether torch is installed: point at absent weight files
    # and reset the cached engine so available() re-evaluates.
    monkeypatch.setattr(services.tts.config, "TTS_WAV_CKPT", "/nonexistent/x.ckpt")
    monkeypatch.setattr(services.tts.config, "TTS_WAV_CONFIG", "/nonexistent/x.yaml")
    monkeypatch.setattr(services.tts, "_engine", None)
    monkeypatch.setattr(services.tts, "_load_error", None)
    assert services.tts_available() is False


def test_health_reports_tts_flag(monkeypatch):
    async def fake_list():
        return list(services.config.REQUIRED_MODELS)
    monkeypatch.setattr(services.oc, "list_models", fake_list)
    h = run(services.health())
    assert "tts_available" in h  # present regardless of install state


# ---- join_info (classroom LAN mode) ----------------------------------------------

def test_join_info_returns_url_and_qr():
    info = services.join_info(port=8000)
    assert info["lan_url"].startswith("http://")
    assert info["lan_url"].endswith(":8000")
    assert len(info["qr_png_base64"]) > 100  # non-trivial PNG payload


def test_companion_routes_to_translate():
    # "Fassara" (translate) keyword => confident => only the translate call happens.
    with patch("app.services.oc.chat", new=AsyncMock(return_value="Sannu")):
        out = run(services.companion("Fassara: hello"))
    assert out["intent"] == "translate"
    assert out["translate"]["translation"] == "Sannu"
