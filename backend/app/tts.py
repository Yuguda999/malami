"""Optional on-device Hausa TTS via YarnGPT2b (Apache-2.0, a Nigerian-accent TTS model).

Deliberately heavy and fully OPTIONAL: torch + the YarnGPT/WavTokenizer stack are large, so
the base app never depends on them. Every import is done lazily inside functions and wrapped
in try/except, so importing this module can't break the app. If the deps or model files are
missing, `available()` returns False, `/api/tts` reports 503, and the frontend falls back to
the browser's speechSynthesis. Install with backend/scripts/fetch_yarngpt.sh.

Why server-side: YarnGPT is torch-only (no ONNX/WASM), so unlike our in-browser Whisper STT
it must run on the backend. It runs on the same on-device box as Ollama — still fully offline
after the one-time model download, and LAN-joined phones get real Hausa audio streamed to them.
"""
from __future__ import annotations

import importlib.util
import io
import os

from . import config

# Cached (audio_tokenizer, model) after first successful load; heavy, so load once.
_engine: tuple | None = None
_load_error: str | None = None


def _deps_present() -> bool:
    """Cheap check (no import/model load): are the python deps + weight files here?"""
    try:
        deps_ok = all(
            importlib.util.find_spec(m) is not None
            for m in ("torch", "torchaudio", "transformers", "yarngpt")
        )
    except (ImportError, ValueError):
        return False
    files_ok = os.path.exists(config.TTS_WAV_CKPT) and os.path.exists(config.TTS_WAV_CONFIG)
    return deps_ok and files_ok


def available() -> bool:
    """True if TTS can plausibly run. Cheap — does NOT load the model (health polls this)."""
    if _engine is not None:
        return True
    if _load_error is not None:
        return False
    return _deps_present()


def _load() -> None:
    """Load model + audio tokenizer once (slow). Records any failure in _load_error."""
    global _engine, _load_error
    if _engine is not None or _load_error is not None:
        return
    try:
        from transformers import AutoModelForCausalLM
        from yarngpt.audiotokenizer import AudioTokenizerV2

        at = AudioTokenizerV2(config.TTS_MODEL, config.TTS_WAV_CKPT, config.TTS_WAV_CONFIG)
        model = AutoModelForCausalLM.from_pretrained(config.TTS_MODEL, torch_dtype="auto").to(at.device)
        _engine = (at, model)
    except Exception as e:  # noqa: BLE001 — any failure => TTS simply unavailable
        _load_error = str(e)


def synthesize(text: str, speaker: str | None = None) -> bytes:
    """Hausa text -> WAV bytes (24kHz). Blocking/CPU-heavy — call via a threadpool."""
    import numpy as np
    import soundfile as sf
    import torch

    _load()
    if _engine is None:
        raise RuntimeError(_load_error or "TTS not available")
    at, model = _engine
    spk = speaker or config.TTS_DEFAULT_SPEAKER
    prompt = at.create_prompt(text, lang="hausa", speaker_name=spk)
    input_ids = at.tokenize_prompt(prompt)
    # Pass an explicit attention_mask + pad_token_id: silences HF's "may observe unexpected
    # behavior" warning and makes generation deterministic/reliable.
    attention_mask = torch.ones_like(input_ids)
    eos_id = getattr(model.config, "eos_token_id", None)
    with torch.no_grad():
        output = model.generate(
            input_ids=input_ids,
            attention_mask=attention_mask,
            pad_token_id=eos_id,
            temperature=0.1,
            repetition_penalty=1.1,
            max_length=4000,
        )
    codes = at.get_codes(output)
    audio = at.get_audio(codes)
    # Write WAV via soundfile — torchaudio.save now routes through torchcodec (extra dep).
    arr = np.asarray(audio.squeeze().cpu(), dtype="float32")
    buf = io.BytesIO()
    sf.write(buf, arr, 24000, format="WAV", subtype="PCM_16")
    return buf.getvalue()
