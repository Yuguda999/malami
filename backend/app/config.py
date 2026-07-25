"""Central config for malami. Everything env-overridable so it stays portable across
the demo laptop, a phone, or a classroom machine — all pointing at a local Ollama."""
import os
from pathlib import Path

# The ONLY network address the app ever touches.
OLLAMA_HOST = os.getenv("OLLAMA_HOST", "http://localhost:11434")

# Two-model pipeline. Primary tutor is Gemma 4 (gemma4:12b) — routing, tutoring, quiz,
# grading, en->ha, and vision all run on it. Low-RAM / CPU-only boxes that can't hold a 12B
# model set MALAMI_TUTOR_MODEL=gemma3:4b for the 4B tier (same app, faster, less fluent
# Hausa). Gemma 4 ships no 4B size, so the down-tier is the prior Gemma generation at 4B.
TUTOR_MODEL = os.getenv("MALAMI_TUTOR_MODEL", "gemma4:12b")         # tutor + quiz + vision
TRANSLATE_MODEL = os.getenv("MALAMI_TRANSLATE_MODEL", "translategemma:4b")  # dedicated ha->en

# Drives the health/offline badge.
REQUIRED_MODELS = [TUTOR_MODEL, TRANSLATE_MODEL]

# Low temp => stable, exam-appropriate answers. num_predict caps output (big CPU-latency
# win); num_thread=0 lets Ollama pick. Override per-box via env.
GEN_OPTIONS = {
    "temperature": float(os.getenv("MALAMI_TEMPERATURE", "0.3")),
    "num_ctx": int(os.getenv("MALAMI_NUM_CTX", "4096")),
    "num_predict": int(os.getenv("MALAMI_NUM_PREDICT", "640")),
    "num_thread": int(os.getenv("MALAMI_NUM_THREAD", "0")),
}

# Keep the model resident between calls so there's no cold-reload stall mid-demo.
# -1 = never unload; or a duration like "10m". Passed as the `keep_alive` chat param.
KEEP_ALIVE = os.getenv("MALAMI_KEEP_ALIVE", "-1")
try:
    KEEP_ALIVE = int(KEEP_ALIVE)  # numeric seconds; else leave as a string like "10m"
except ValueError:
    pass

# Fire a tiny generation at startup so the first real request is warm. Disable with =0.
PREWARM = os.getenv("MALAMI_PREWARM", "1") == "1"

# ---- optional Nigerian-accent TTS (YarnGPT2b) — see app/tts.py + scripts/fetch_yarngpt.sh ----
# Heavy (torch), entirely opt-in. Absent deps/weights => app runs fine, frontend falls
# back to browser speechSynthesis.
_TTS_DIR = os.getenv("MALAMI_TTS_DIR", str(Path(__file__).resolve().parent.parent / "models"))
TTS_MODEL = os.getenv("MALAMI_TTS_MODEL", "saheedniyi/YarnGPT2b")
TTS_WAV_CKPT = os.getenv("MALAMI_TTS_WAV_CKPT", f"{_TTS_DIR}/wavtokenizer_large_speech_320_24k.ckpt")
TTS_WAV_CONFIG = os.getenv(
    "MALAMI_TTS_WAV_CONFIG",
    f"{_TTS_DIR}/wavtokenizer_mediumdata_frame75_3s_nq1_code4096_dim512_kmeans200_attn.yaml",
)
# Default voice is Nigerian ENGLISH: lessons are English-primary now, and a Hausa-lang
# voice mangles the English. Flip to lang="hausa"/speaker="hausa_female1" via env if wanted.
TTS_DEFAULT_LANG = os.getenv("MALAMI_TTS_LANG", "english")
TTS_DEFAULT_SPEAKER = os.getenv("MALAMI_TTS_SPEAKER", "idera")

# CPU vision can be slow, so keep this generous.
REQUEST_TIMEOUT = float(os.getenv("MALAMI_TIMEOUT", "180"))

MAX_IMAGE_BYTES = int(os.getenv("MALAMI_MAX_IMAGE_BYTES", str(8 * 1024 * 1024)))  # 8 MB

# CORS — frontend runs on its own Vite server. Comma-separated origins, env-overridable.
CORS_ORIGINS = os.getenv(
    "MALAMI_CORS_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173",
).split(",")

# Classroom LAN mode: also serve the built frontend (frontend/dist) at "/" so a whole
# classroom reaches ONE origin/port over local WiFi. See scripts/classroom_mode.sh.
SERVE_STATIC = os.getenv("MALAMI_SERVE_STATIC", "0") == "1"

# In classroom mode static + API share one port (same-origin), but if the frontend is ever
# served separately on the LAN, allow any origin rather than enumerating every laptop's IP.
if SERVE_STATIC:
    CORS_ORIGINS = ["*"]
