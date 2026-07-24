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

def test_companion_routes_to_lesson():
    router_raw = '{"intent": "solve", "topic": "linear equations", "direction": null}'
    lesson_raw = '{"simple_explanation_ha": "e", "final_answer_ha": "x = 3"}'
    with patch("app.services.oc.chat", new=AsyncMock(side_effect=[router_raw, lesson_raw])):
        out = run(services.companion("Solve 2x+5=11"))
    assert out["intent"] == "solve"
    assert out["lesson"]["final_answer_ha"] == "x = 3"


def test_companion_routes_to_quiz():
    router_raw = '{"intent": "quiz", "topic": "photosynthesis", "direction": null}'
    quiz_raw = '[{"q_ha": "q1", "answer_ha": "a1"}]'
    with patch("app.services.oc.chat", new=AsyncMock(side_effect=[router_raw, quiz_raw])):
        out = run(services.companion("Give me a quiz on photosynthesis"))
    assert out["intent"] == "quiz"
    assert out["quiz"] == [{"q_ha": "q1", "answer_ha": "a1"}]


# ---- join_info (classroom LAN mode) ----------------------------------------------

def test_join_info_returns_url_and_qr():
    info = services.join_info(port=8000)
    assert info["lan_url"].startswith("http://")
    assert info["lan_url"].endswith(":8000")
    assert len(info["qr_png_base64"]) > 100  # non-trivial PNG payload


def test_companion_routes_to_translate():
    router_raw = '{"intent": "translate", "topic": "x", "direction": "en2ha"}'
    with patch("app.services.oc.chat", new=AsyncMock(side_effect=[router_raw, "Sannu"])):
        out = run(services.companion("Fassara: hello"))
    assert out["intent"] == "translate"
    assert out["translate"]["translation"] == "Sannu"
