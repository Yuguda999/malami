// On-device speech-to-text via transformers.js (WASM/WebGPU Whisper) — deliberately NOT
// the browser `SpeechRecognition` API, which is cloud-based in Chrome for most languages
// and would quietly break malami's "runs entirely offline" story mid-demo. The Whisper
// model weights download once (like `ollama pull`) and are cached by the browser after.
//
// Best-effort: Whisper's Hausa transcription quality is moderate (low-resource language).
// This is a stretch feature — text/photo stay the reliable demo path (see docs/DEMO.md).
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@xenova/transformers'

const MODEL = import.meta.env.VITE_WHISPER_MODEL ?? 'Xenova/whisper-base'

// Fully offline: the Whisper weights + onnxruntime WASM are served from our own origin
// (public/models + public/ort, populated by scripts/fetch_whisper.sh). No HuggingFace/CDN
// at runtime at all — voice works air-gapped, like the rest of the app.
//   /models/<id>/...  ← model files      /ort/*.wasm ← onnxruntime runtime
env.allowLocalModels = true
env.allowRemoteModels = false
env.localModelPath = '/models/'
env.useBrowserCache = true
// Point the ONNX WASM backend at our locally-served copies (default fetches from a CDN).
env.backends.onnx.wasm.wasmPaths = '/ort/'

let loading: Promise<AutomaticSpeechRecognitionPipeline> | null = null

function getTranscriber(): Promise<AutomaticSpeechRecognitionPipeline> {
  if (!loading) {
    loading = pipeline('automatic-speech-recognition', MODEL) as Promise<AutomaticSpeechRecognitionPipeline>
  }
  return loading
}

// Decode a recorded audio Blob into mono Float32 PCM at 16kHz (what Whisper expects).
async function decodeTo16kMono(blob: Blob): Promise<Float32Array> {
  const arrayBuffer = await blob.arrayBuffer()
  const ctx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 })
  try {
    const buf = await ctx.decodeAudioData(arrayBuffer)
    return buf.getChannelData(0)
  } finally {
    ctx.close()
  }
}

export async function transcribeHausa(blob: Blob): Promise<string> {
  const audio = await decodeTo16kMono(blob)
  const transcriber = await getTranscriber()
  const out = await transcriber(audio, { language: 'hausa', task: 'transcribe' })
  const result = Array.isArray(out) ? out[0] : out
  return (result?.text ?? '').trim()
}

// Kick off the model download early (e.g. on app mount) so the first recording doesn't
// have to wait for it — mirrors the "OFFLINE ✓" pre-warm pattern already used for Ollama.
export function preloadWhisper() {
  getTranscriber().catch(() => {
    /* surfaced when the user actually tries to record, not worth blocking startup on */
  })
}
