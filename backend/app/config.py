"""Central config for malami. Everything env-overridable so the app stays portable
across the demo laptop, a phone, or a classroom machine — all pointing at a local Ollama."""
import os
from pathlib import Path

# Ollama runs locally — this is the ONLY network address the app ever touches.
OLLAMA_HOST = os.getenv("OLLAMA_HOST", "http://localhost:11434")

# Two-model pipeline.
TUTOR_MODEL = os.getenv("MALAMI_TUTOR_MODEL", "gemma3:4b")          # tutor + quiz + vision
TRANSLATE_MODEL = os.getenv("MALAMI_TRANSLATE_MODEL", "translategemma:4b")  # EN<->HA

# Models we expect present for full functionality (drives the health/offline badge).
REQUIRED_MODELS = [TUTOR_MODEL, TRANSLATE_MODEL]

# Generation defaults. Low temp => stable, exam-appropriate answers.
# num_predict caps output so the model can't ramble (big CPU-latency win); num_thread=0
# lets Ollama pick (usually all cores). Override per-box via env.
GEN_OPTIONS = {
    "temperature": float(os.getenv("MALAMI_TEMPERATURE", "0.3")),
    "num_ctx": int(os.getenv("MALAMI_NUM_CTX", "4096")),
    "num_predict": int(os.getenv("MALAMI_NUM_PREDICT", "640")),
    "num_thread": int(os.getenv("MALAMI_NUM_THREAD", "0")),
}

# Keep the model resident in RAM between calls so there's no cold-reload stall mid-demo.
# -1 = never unload; or a duration like "10m". Passed as the `keep_alive` chat param.
KEEP_ALIVE = os.getenv("MALAMI_KEEP_ALIVE", "-1")
try:
    KEEP_ALIVE = int(KEEP_ALIVE)  # numeric seconds (-1 = forever); else leave as a string like "10m"
except ValueError:
    pass

# Fire a tiny generation at startup so the first real request is warm. Disable with =0.
PREWARM = os.getenv("MALAMI_PREWARM", "1") == "1"

# ---- optional Hausa TTS (YarnGPT2b) — see app/tts.py + scripts/fetch_yarngpt.sh ----
# Heavy (torch); entirely opt-in. If the deps/weights below aren't present the app runs
# fine and the frontend falls back to browser speechSynthesis.
_TTS_DIR = os.getenv("MALAMI_TTS_DIR", str(Path(__file__).resolve().parent.parent / "models"))
TTS_MODEL = os.getenv("MALAMI_TTS_MODEL", "saheedniyi/YarnGPT2b")
TTS_WAV_CKPT = os.getenv("MALAMI_TTS_WAV_CKPT", f"{_TTS_DIR}/wavtokenizer_large_speech_320_24k.ckpt")
TTS_WAV_CONFIG = os.getenv(
    "MALAMI_TTS_WAV_CONFIG",
    f"{_TTS_DIR}/wavtokenizer_mediumdata_frame75_3s_nq1_code4096_dim512_kmeans200_attn.yaml",
)
TTS_DEFAULT_SPEAKER = os.getenv("MALAMI_TTS_SPEAKER", "hausa_female1")

# Request timeout (seconds). CPU vision can be slow, so keep this generous.
REQUEST_TIMEOUT = float(os.getenv("MALAMI_TIMEOUT", "180"))

# Upload guard.
MAX_IMAGE_BYTES = int(os.getenv("MALAMI_MAX_IMAGE_BYTES", str(8 * 1024 * 1024)))  # 8 MB

# CORS — frontend runs on its own server (Vite). Comma-separated origins, env-overridable.
CORS_ORIGINS = os.getenv(
    "MALAMI_CORS_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173",
).split(",")

# Classroom LAN mode: when set, the backend also serves the built frontend (frontend/dist)
# as static files at "/", so a whole classroom reaches ONE origin/port over local WiFi —
# no separate Vite server, no per-student install. See scripts/classroom_mode.sh.
SERVE_STATIC = os.getenv("MALAMI_SERVE_STATIC", "0") == "1"

# In classroom mode, CORS is same-origin anyway (static + API share one port), but if the
# frontend is ever served separately on the LAN, allow any origin rather than requiring
# every classroom laptop's IP to be enumerated up front.
if SERVE_STATIC:
    CORS_ORIGINS = ["*"]
