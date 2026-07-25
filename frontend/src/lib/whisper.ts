// On-device Whisper (transformers.js), NOT browser SpeechRecognition which is cloud-based
// in Chrome and would break the offline story.
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@xenova/transformers'

const MODEL = import.meta.env.VITE_WHISPER_MODEL ?? 'Xenova/whisper-base'

// Self-host weights + onnxruntime WASM from our own origin so voice works fully offline.
env.allowLocalModels = true
env.allowRemoteModels = false
env.localModelPath = '/models/'
env.useBrowserCache = true
env.backends.onnx.wasm.wasmPaths = '/ort/'

let loading: Promise<AutomaticSpeechRecognitionPipeline> | null = null

function getTranscriber(): Promise<AutomaticSpeechRecognitionPipeline> {
  if (!loading) {
    loading = pipeline('automatic-speech-recognition', MODEL) as Promise<AutomaticSpeechRecognitionPipeline>
  }
  return loading
}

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

// Auto-detect language rather than pinning to Hausa — pinning mangled the now-common English speech.
export async function transcribe(blob: Blob): Promise<string> {
  const audio = await decodeTo16kMono(blob)
  const transcriber = await getTranscriber()
  const out = await transcriber(audio, { task: 'transcribe' })
  const result = Array.isArray(out) ? out[0] : out
  return (result?.text ?? '').trim()
}

// Pre-warm the model on mount so the first recording doesn't wait on the download.
export function preloadWhisper() {
  getTranscriber().catch(() => {})
}
