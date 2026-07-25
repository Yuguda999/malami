# malami — Architecture

## Pipeline
```mermaid
flowchart LR
  U[Student<br/>type / photo / voice] --> W[Frontend PWA<br/>React+Vite+Tailwind<br/>:5173 / :4173<br/>or served by backend in classroom mode]
  U -.->|mic, best-effort| WH[Whisper WASM<br/>on-device, transformers.js]
  WH -.-> W
  W -->|HTTP| R
  subgraph BE [Backend · FastAPI :8000 · backend/app/]
    R[main.py routes] --> S[services.py] --> P[prompts.py]
    S --> C[ollama_client.py]
    S --> RT{route_intent<br/>agentic router}
    RT -->|solve/explain| L[lesson<br/>structured JSON]
    RT -->|quiz| Q[quiz]
    RT -->|translate| TR[translate]
    RT -.->|bad/no JSON| H[_heuristic_intent<br/>fallback]
  end
  S -->|ask/quiz/vision/lesson/route + en→ha| G[gemma3:4b]
  S -->|ha→en| T[translategemma:4b]
  C -->|localhost:11434 ONLY| O[(Ollama<br/>on-device)]
  G --- O
  T --- O
  W -.->|speechSynthesis, on-device| SP[Hausa TTS<br/>best-effort]
```
Two separate servers by default. Frontend is an installable **PWA**: `vite-plugin-pwa`
generates a service worker that precaches the app shell, so the UI opens with no internet.
In **classroom LAN mode** (`scripts/classroom_mode.sh`), the backend itself serves the
built frontend via `StaticFiles`, so API + PWA share one origin/port — reachable from any
phone on the same local WiFi. All runtime data flows frontend → backend → local Ollama (or
stays entirely in-browser for voice) — nothing leaves the device/LAN.

## Request flows
- **companion (agentic entry point)** — free-form text → `route_intent_fast`: if a hint
  regex fires (math/quiz/translate) the intent is obvious and the router model call is
  **skipped entirely** (the main latency win); only ambiguous concept text asks `gemma3:4b`
  for `{intent, topic, direction}`, with `_heuristic_intent` as the parse-failure fallback.
  The chosen intent dispatches to `lesson`/`quiz`/`translate`, normalized into one shape.
- **companion/stream** — same routing, but the lesson is streamed as NDJSON: `chat_stream`
  yields token deltas, and `_stream_json_objects` brace-matches complete JSON objects out
  of the growing buffer and forwards each the instant it closes — robust to the 4B model
  emitting a pretty-printed array in a ```json fence instead of true NDJSON. The frontend
  folds each section into the lesson card as it arrives (`applySection` in `App.tsx`), so
  the card fills in progressively instead of after one big blocking call.
- **speed** — the model is kept resident (`keep_alive=-1`), prewarmed at boot in a
  background task (server accepts connections immediately), and output is capped
  (`num_predict`) so generations stay short on CPU.
- **code-switching (correctness)** — `gemma3:4b` reasons correctly in English but produces
  wrong content when forced to reason+write purely in Hausa. `prompts.CODESWITCH_RULES`
  (shared across tutor/lesson/stream/quiz/grade/vision/followup) therefore keeps math,
  steps, technical terms, and the final answer in **English** and uses **Hausa** for
  explanation/framing — fixing correctness while matching the track's code-switch goal.
- **level** — no toggle: the same prompts instruct Gemma to infer secondary vs university
  from the question and scale depth. The "learn next" topic is Gemma-generated per lesson
  (`next_topic`), not a hardcoded curriculum.
- **lesson** — text + kind (`solve`/`explain`) → `LESSON_SYSTEM` → `gemma3:4b` asked for a
  structured JSON object (explanation, key terms, steps, mistakes, mini-quiz, summary,
  next_topic) →
  `_normalize_lesson` (lenient: same fence/prose-stripping as quiz parsing, always returns
  the full shape so the UI never special-cases a parse failure).
- **grade** — question + reference + student's typed answer → `gemma3:4b` → lenient
  correct/feedback JSON; feeds the client-side mastery tally
  (`frontend/src/lib/store.ts::recordAttempt`).
- **translate** — direction resolved (explicit or auto via `detect_lang`) → `translategemma:4b`.
- **quiz** — topic → `gemma3:4b` asked for strict JSON → `_parse_quiz` (lenient: strips
  fences/prose, extracts outermost `[...]`, falls back to raw text).
- **vision** — image bytes → `gemma3:4b` multimodal, one pass (OCR + reasoning + Hausa out).
- **join_info** — classroom LAN mode: detects the LAN IP via a routing-only UDP "connect"
  (no packets sent) and generates a join QR locally with the `qrcode` package — no network
  call either way.
- **health** — lists local models; drives the OFFLINE ✓ badge. Only touches localhost.
- **voice-in (best-effort, client-side)** — mic → recorded audio decoded to 16kHz mono PCM
  → Whisper (tiny/base, WASM via `@xenova/transformers`, self-hosted) → transcript fills the
  composer for the student to check/edit. No backend/network.
- **voice-out (best-effort, optional backend)** — `SpeakButton` first tries `/api/tts`
  (YarnGPT2b, a torch-only Nigerian-accent Hausa TTS running on the backend — real Hausa
  voice, on-device/offline after `fetch_yarngpt.sh`). If that service isn't installed
  (`tts_available:false` / 503), it falls back to browser `speechSynthesis`, which degrades
  to a default voice with an on-screen note when no Hausa voice exists. Both paths are
  isolated so they can't destabilize the reliable text/photo path.

## Model choices
| Need | Model | Why |
|---|---|---|
| Tutor / quiz / vision / routing | **`gemma4:12b`** (default) | Gemma 4 — multimodal (text+image), strong multilingual incl. Hausa; the smallest Gemma 4 size (it ships no 4B) |
| Low-RAM / CPU-only tier | `gemma3:4b` | drop-in via `MALAMI_TUTOR_MODEL=gemma3:4b`; 3.3GB, runs on a cheap CPU box — faster, less-fluent Hausa. What the demo laptop runs |
| EN↔HA translation | `translategemma:4b` | fine-tuned for translation; Hausa in its 55 langs; higher fidelity than the general model |

**Gemma 4 has no 4B variant** — the sizes are 12B, 26B, 31B. So malami defaults to
`gemma4:12b` and *down-tiers* to the previous-generation `gemma3:4b` when the hardware can't
hold a 12B model (set `MALAMI_TUTOR_MODEL=gemma3:4b`). The two tiers are wire-compatible —
same prompts, same JSON contract, same endpoints — because the English-first code-switch
doctrine is what keeps answers correct on *either* model. The agentic router reuses the
tutor model for classification (no extra model); `translategemma:4b` is only invoked on
`/api/translate`. `keep_alive=-1` keeps the tutor resident to avoid CPU model-swap thrash.

## Why not AirLLM
AirLLM streams model layers from disk to run 70B–405B models on tiny **GPU VRAM**. This
project is CPU-only with 4B models — no memory problem exists, and on CPU the layer-streaming
approach is unusably slow. Ollama already delivers offline, air-gapped inference. AirLLM
would add heavy deps and solve a problem malami doesn't have.

## Offline guarantee
The only network address in the codebase is `OLLAMA_HOST` (default `localhost:11434`), plus
the LAN itself in classroom mode (still no WAN/internet). No telemetry, no external APIs.
Two one-time download exceptions, both done before the demo: `backend/scripts/pull_models.sh`
(Gemma models) and `frontend/scripts/fetch_whisper.sh` (Whisper model + onnxruntime WASM into
`public/`). After the latter, voice too is fully self-hosted — served from the app's own
origin (`/models`, `/ort`), no CDN at runtime — so it works air-gapped, including on phones
that join over the classroom LAN.
