#!/usr/bin/env bash
# One-time setup for OPTIONAL on-device Hausa TTS via YarnGPT2b (Apache-2.0).
#
# IMPORTANT: the TTS stack (outetts -> openai-whisper -> numba, etc.) has NO wheels for
# Python 3.14, so this builds a dedicated **Python 3.12** venv (.venv-tts) and installs the
# whole backend + TTS there. Run the backend from .venv-tts to get TTS; the default .venv
# (3.14) keeps running the core app fine without it.
#
# Deps are pinned to yarngpt's own requirements.txt (outetts==0.2.3), which avoids the newer
# outetts that drags pygame (the build failure you hit). Needs internet ONCE.
set -euo pipefail

cd "$(dirname "$0")/.."   # backend/

PY="${MALAMI_TTS_PYTHON:-python3.12}"
command -v "$PY" >/dev/null || { echo "Need $PY on PATH (3.14 lacks TTS wheels). Install it or set MALAMI_TTS_PYTHON."; exit 1; }

VENV=.venv-tts
if [ ! -d "$VENV" ]; then
  echo "Creating $VENV ($($PY --version))..."
  "$PY" -m venv "$VENV"
fi
PIP="$VENV/bin/pip"
$PIP install -q -U pip

echo "Installing core backend deps into $VENV..."
$PIP install -q -r requirements.txt

echo "Installing torch..."
# CPU by default (~200MB); MALAMI_TTS_CUDA=1 for the CUDA wheels (~2GB) on an NVIDIA GPU.
if [ "${MALAMI_TTS_CUDA:-0}" = "1" ]; then
  $PIP install torch torchaudio
else
  $PIP install torch torchaudio --index-url https://download.pytorch.org/whl/cpu
fi

echo "Installing TTS deps (pinned to yarngpt's requirements — avoids pygame)..."
$PIP install numpy "outetts==0.2.3" "transformers==4.47.1" uroman inflect gdown

# yarngpt has no setup.py/pyproject — it's a plain package folder, so drop it straight into
# site-packages (its repo root IS the `yarngpt` package: __init__.py, audiotokenizer.py, ...).
echo "Installing yarngpt package into site-packages..."
SP="$($VENV/bin/python -c 'import site; print(site.getsitepackages()[0])')"
rm -rf "$SP/yarngpt"
git clone --quiet --depth 1 https://github.com/saheedniyi02/yarngpt.git "$SP/yarngpt"
rm -rf "$SP/yarngpt/.git"

mkdir -p models
cd models
CFG="wavtokenizer_mediumdata_frame75_3s_nq1_code4096_dim512_kmeans200_attn.yaml"
CKPT="wavtokenizer_large_speech_320_24k.ckpt"
[ -f "$CFG" ]  || { echo "Downloading WavTokenizer config...";     wget -q "https://huggingface.co/novateur/WavTokenizer-medium-speech-75token/resolve/main/${CFG}"; }
[ -f "$CKPT" ] || { echo "Downloading WavTokenizer checkpoint..."; ../"$VENV"/bin/gdown 1-ASeEkrn4HY49yZWHTASgfGFNXdVnLTt -O "$CKPT"; }

echo
echo "Done. Run the backend from the TTS venv to enable /api/tts:"
echo "   backend/.venv-tts/bin/uvicorn app.main:app --port 8000"
echo "Then: curl -s localhost:8000/api/health | grep tts_available   # -> true"
