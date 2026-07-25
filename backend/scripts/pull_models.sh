#!/usr/bin/env bash
# One-time model download for malami. Needs internet ONCE; after this the app runs fully offline.
set -euo pipefail

# Primary tutor model. Gemma 4 (12B) is the smallest Gemma 4 size — it ships no 4B variant.
# Override for a lighter/heavier pull, e.g. TUTOR_MODEL=gemma4:26b, or the low-RAM 4B tier:
#   TUTOR_MODEL=gemma3:4b bash backend/scripts/pull_models.sh
TUTOR_MODEL="${MALAMI_TUTOR_MODEL:-gemma4:12b}"
TRANSLATE_MODEL="${MALAMI_TRANSLATE_MODEL:-translategemma:4b}"

echo "Pulling Gemma models for malami (offline tutor)..."
ollama pull "$TUTOR_MODEL"        # tutor + quiz + vision (multimodal), intent routing, en->ha
ollama pull "$TRANSLATE_MODEL"    # dedicated ha->en translation

echo
echo "Done. Installed models:"
ollama list | grep -E "$(echo "$TUTOR_MODEL" | cut -d: -f1)|$(echo "$TRANSLATE_MODEL" | cut -d: -f1)" || true
echo
echo "Low-RAM / CPU-only box that can't run a 12B model? Use the 4B tier instead:"
echo "  MALAMI_TUTOR_MODEL=gemma3:4b bash backend/scripts/pull_models.sh"
echo "  MALAMI_TUTOR_MODEL=gemma3:4b uvicorn app.main:app --host 0.0.0.0 --port 8000"
echo
echo "Now run:  uvicorn app.main:app --host 0.0.0.0 --port 8000"
