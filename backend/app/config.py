"""Central config for malami. Everything env-overridable so the app stays portable
across the demo laptop, a phone, or a classroom machine — all pointing at a local Ollama."""
import os

# Ollama runs locally — this is the ONLY network address the app ever touches.
OLLAMA_HOST = os.getenv("OLLAMA_HOST", "http://localhost:11434")

# Two-model pipeline.
TUTOR_MODEL = os.getenv("MALAMI_TUTOR_MODEL", "gemma3:4b")          # tutor + quiz + vision
TRANSLATE_MODEL = os.getenv("MALAMI_TRANSLATE_MODEL", "translategemma:4b")  # EN<->HA

# Models we expect present for full functionality (drives the health/offline badge).
REQUIRED_MODELS = [TUTOR_MODEL, TRANSLATE_MODEL]

# Generation defaults. Low temp => stable, exam-appropriate answers.
GEN_OPTIONS = {
    "temperature": float(os.getenv("MALAMI_TEMPERATURE", "0.3")),
    "num_ctx": int(os.getenv("MALAMI_NUM_CTX", "4096")),
}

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
