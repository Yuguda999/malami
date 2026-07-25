#!/usr/bin/env bash
# Classroom LAN hotspot mode: builds the PWA, serves it + the API on ONE port, bound to
# 0.0.0.0 so any phone on the same WiFi (teacher's laptop hotspot or classroom router —
# no internet uplink needed) can join by scanning the QR shown in the app header.
set -euo pipefail

cd "$(dirname "$0")/../.."   # repo root

echo "Building frontend (frontend/dist)..."
(cd frontend && npm install --silent && npm run build --silent)

echo "Starting malami in classroom mode..."
export MALAMI_SERVE_STATIC=1
cd backend
# Prefer the TTS venv (.venv-tts, Python 3.12) if it exists — it runs the whole app AND
# enables the YarnGPT Hausa voice. Otherwise use the default .venv (core app, browser TTS).
if [ -d .venv-tts ]; then
  VENV=.venv-tts
else
  VENV=.venv
  if [ ! -d .venv ]; then
    python3 -m venv .venv
    .venv/bin/pip install -q -r requirements.txt
  fi
fi
echo "Using $VENV"
"$VENV"/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
