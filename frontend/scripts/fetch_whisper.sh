#!/usr/bin/env bash
# One-time fetch of the on-device Whisper model + onnxruntime WASM into public/, so voice
# STT runs FULLY offline (no HuggingFace/CDN at runtime). Needs internet ONCE; after this
# the model is served by our own origin like everything else. Mirrors pull_models.sh.
set -euo pipefail

MODEL="${1:-Xenova/whisper-base}"
cd "$(dirname "$0")/.."   # frontend/

DEST="public/models/${MODEL}"
mkdir -p "$DEST/onnx"

BASE="https://huggingface.co/${MODEL}/resolve/main"
FILES=(
  config.json
  tokenizer.json
  tokenizer_config.json
  preprocessor_config.json
  generation_config.json
  onnx/encoder_model_quantized.onnx
  onnx/decoder_model_merged_quantized.onnx
)

echo "Fetching ${MODEL} into ${DEST} ..."
for f in "${FILES[@]}"; do
  echo "  $f"
  curl -fsSL "${BASE}/${f}" -o "${DEST}/${f}"
done

# onnxruntime-web WASM (served locally too, else it fetches from a CDN at runtime).
echo "Copying onnxruntime WASM into public/ort/ ..."
mkdir -p public/ort
cp node_modules/onnxruntime-web/dist/*.wasm public/ort/

echo "Done. Voice STT now runs fully offline (served from /models + /ort)."
