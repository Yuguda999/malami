#!/usr/bin/env bash
# One-time model download for malami. Needs internet ONCE; after this the app runs fully offline.
set -euo pipefail

echo "Pulling Gemma models for malami (offline tutor)..."
ollama pull gemma3:4b          # tutor + quiz + vision (multimodal)
ollama pull translategemma:4b  # dedicated EN<->HA translation

echo
echo "Done. Installed models:"
ollama list | grep -E 'gemma3:4b|translategemma:4b' || true
echo
echo "Now run:  uvicorn app.main:app --host 0.0.0.0 --port 8000"
