# malami — Offline Hausa Learning Companion 📚

> Malamin karatu na Hausa da ke gudana a na'ura, ba tare da intanet ba.

An AI learning companion for Northern Nigerian secondary-school students — deliberately
**not another chatbot**. Ask (or **snap a photo of**) an exam question or topic — in
**English or Hausa** — and Gemma itself decides what you need (solve a problem, explain a
concept, quiz you, or translate), then hands back a **structured lesson card**: simple
explanation, key terms, worked steps, common mistakes, and a mini self-quiz — not one
paragraph in a chat thread. Answer the mini-quiz and get graded instantly; a mastery bar
and a "learn next" nudge keep the session going. A **classroom LAN mode** turns one
teacher's laptop into a whole offline classroom — students join over local WiFi by
scanning a QR code, no per-device install, no internet at all. **Everything runs
locally** via [Ollama](https://ollama.com) — it works when the school internet is down.

Built for Track 1 (Local Languages & Literacy).

## The story
A pupil in Zaria has a physics exam. The textbook is in English, the school Wi-Fi is
down. Her teacher opens `malami` on the class laptop in **classroom mode** and shows a
QR code — the whole class joins from their own phone browsers over the laptop's local
WiFi, no data plan, no per-device install. A student types `Solve 2x + 5 = 11`; Gemma
routes it to the solver and returns a structured Hausa walkthrough ending at `x = 3` —
`(equation)` kept in English so the term is familiar on exam day — plus a 2-question
self-check and a mastery bar. No cloud, no data leaving the local network.

## Why not just a chatbot
Research into prior Gemma hackathon entries (e.g. "African Intelligence" on Kaggle) and
the Gemma 3n Impact Challenge winners showed the same pattern: **open-ended chat UIs blend
together**; winners tie Gemma to one concrete structured workflow instead. malami follows
that pattern with four deliberate differentiators:
1. **Agentic routing** — Gemma classifies intent (solve/explain/quiz/translate) before any
   worker prompt runs; a deterministic heuristic is the fallback so a bad generation never
   breaks the demo (`backend/app/services.py::route_intent`).
2. **Structured, non-chat UI** — a home screen of action cards + a single-focus lesson
   card per interaction, not a growing chat thread (`frontend/src/components/LessonCard.tsx`).
3. **Client-side mastery tracking** — per-topic quiz tallies drive a progress bar and a
   curated "learn next" suggestion (`frontend/src/lib/curriculum.ts`).
4. **Classroom LAN hotspot mode** — one device serves a whole physical classroom over local
   WiFi, not one device per student (`backend/scripts/classroom_mode.sh`).

## Stack
- **Ollama** for on-device inference (CPU-friendly; no GPU required).
- **`gemma3:4b`** — tutoring, quiz/grade generation, **vision** (reads textbook photos),
  intent routing, and en→ha.
- **`translategemma:4b`** — ha→en translation (Hausa is among its 55 languages).
- **Backend:** FastAPI (API-only). **Frontend:** React + Vite + Tailwind + Framer Motion,
  installable **PWA** (offline app shell via service worker), or served by the backend
  itself in classroom LAN mode.
- **Voice (best-effort):** on-device Whisper via `@xenova/transformers` (WASM) for Hausa
  speech-to-text — not the browser `SpeechRecognition` API, which is cloud-based in most
  browsers and would break the offline story. TTS via native `speechSynthesis`.

## Repo layout
```
malami/
  backend/    # FastAPI API + Ollama pipeline + tests
    app/  tests/  requirements.txt  scripts/pull_models.sh  scripts/classroom_mode.sh
  frontend/   # React + Vite PWA (Tailwind, Framer Motion)
    src/  public/  vite.config.ts
  docs/       # architecture + demo script
```
Two separate servers (frontend calls backend over HTTP; CORS handled backend-side).

## Setup & run
```bash
# 0. One-time model download (needs internet ONCE; app is offline after this).
bash backend/scripts/pull_models.sh

# 1. Backend (terminal A)
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --port 8000

# 2. Frontend (terminal B)
cd frontend
npm install
npm run dev            # dev server at http://localhost:5173
#   or: npm run build && npm run preview   # prod PWA at http://localhost:4173
```
Open the frontend URL. The top-right badge shows **OFFLINE ✓** once both models are present.
Point the frontend at a non-default backend with `VITE_API_BASE` (e.g. in `frontend/.env`).

### Classroom LAN mode
```bash
bash backend/scripts/classroom_mode.sh
```
Builds the frontend, then serves **both** the API and the built PWA on one port
(`0.0.0.0:8000`) — no separate Vite server. Open the "Bude aji" (open classroom) button in
the header for a join QR + LAN URL; any phone on the same WiFi (including the teacher
laptop's own hotspot, with no WAN uplink at all) can scan it and join. Ollama serves one
model at a time on CPU, so concurrent student requests queue — fine for a handful of
phones, not production scale.

## API
| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/api/companion/stream` | `{text}` | **NDJSON stream** — one section dict per line (`intent`, `explanation`, `step`, `answer`, `term`, `mistake`, `quiz`, `summary`, `done`) so the UI renders progressively. The default path the UI uses. |
| POST | `/api/companion` | `{text}` | `{intent, topic, lesson?\|quiz?\|translate?}` — non-streaming **agentic entry point**: Gemma routes intent, dispatches, normalizes the result |
| POST | `/api/ask` | `{text, mode: explain\|stepbystep}` | `{answer_ha}` |
| POST | `/api/translate` | `{text, direction: en2ha\|ha2en\|auto}` | `{translation, src, tgt}` |
| POST | `/api/quiz` | `{topic, n, level}` | `{questions:[{q_ha, answer_ha}]}` |
| POST | `/api/followup/stream` | `{context, question}` | **text stream** — multi-turn follow-up on a lesson; `context` carries the prior lesson + earlier turns so Gemma keeps the thread |
| POST | `/api/grade` | `{question, reference, student_answer}` | `{correct, feedback_ha}` |
| POST | `/api/vision` | multipart `image` + `prompt` | `{answer_ha}` |
| GET | `/api/join_info` | — | `{lan_url, qr_png_base64}` — classroom join QR, generated locally, no network |
| GET | `/api/health` | — | `{ollama_up, models_ready, all_ready, offline}` |

## Configuration
Backend, env-overridable (see `backend/app/config.py`): `OLLAMA_HOST`, `MALAMI_TUTOR_MODEL`,
`MALAMI_TRANSLATE_MODEL`, `MALAMI_TEMPERATURE`, `MALAMI_TIMEOUT`, `MALAMI_MAX_IMAGE_BYTES`,
`MALAMI_CORS_ORIGINS`, `MALAMI_SERVE_STATIC` (classroom LAN mode — mounts `frontend/dist`).
**Speed knobs:** `MALAMI_NUM_PREDICT` (output cap, default 640), `MALAMI_NUM_THREAD`
(0 = auto), `MALAMI_KEEP_ALIVE` (model residency, default `-1` = never unload),
`MALAMI_PREWARM` (1 = warm the model at boot, in the background so startup isn't blocked).
Frontend: `VITE_API_BASE` (backend URL, default `http://localhost:8000`),
`VITE_WHISPER_MODEL` (voice STT model, default `Xenova/whisper-base`).

Low-RAM / phone story: set `MALAMI_TUTOR_MODEL=gemma3:1b` for a faster, text-only build.

## Tests
```bash
cd backend
.venv/bin/python -m pytest tests/   # Ollama is mocked — no models needed
```

## Offline proof
Disable networking, then use the app. The frontend shell is cached by the PWA service
worker; the only runtime traffic is frontend → backend → `localhost:11434` (Ollama), all
local. The badge stays green. See `docs/DEMO.md` for the judge walkthrough.

## Speed & streaming
- **Streaming:** `/api/companion/stream` emits the lesson section-by-section (NDJSON), so
  the card fills in as Gemma generates — first content in a few seconds instead of waiting
  for the whole answer. A brace-matching scanner harvests each JSON object from the token
  stream even when the 4B model emits a pretty-printed array instead of clean NDJSON
  (`backend/app/services.py::_stream_json_objects`).
- **Heuristic-first routing:** math/quiz/translate inputs skip the router model call
  entirely (`route_intent_fast`) — only ambiguous concept text pays for the extra
  classification round-trip.
- **Model stays hot:** `keep_alive=-1` + background prewarm at boot avoid cold-reload
  stalls mid-demo.
- **Capped output + tuned threads** (`num_predict`, `num_thread`) keep generations short
  and CPU-saturating.

## Notes & known limits
- On a CPU box, the first generation after startup is slow (model load); vision is
  ~30s+/image. The UI shows a "yana tunani…" spinner. Streaming hides most of this on the
  text path by showing sections as they land.
- **Translation routing:** `ha→en` uses `translategemma:4b` (clean); `en→ha` uses
  `gemma3:4b` because TranslateGemma tends to emit Ajami (Arabic-script) Hausa, whereas
  Nigerian schools use Boko (Latin). Full **sentences** translate well; isolated technical
  **terms** (e.g. "gravity") are unreliable on 4B models — a low-resource ceiling.
- Hausa fluency on 4B is decent but imperfect (occasional repetition/odd phrasing). Larger
  variants (`gemma3:12b`, `translategemma:12b`) improve it if the hardware allows.
- AirLLM was evaluated and **not used** — it targets a GPU-VRAM constraint this project
  doesn't have (see `docs/architecture.md`).
- **Voice is best-effort.** On-device Whisper (`@xenova/transformers`) handles Hausa
  speech-to-text reasonably but imperfectly — Hausa is low-resource for Whisper too. The
  transcript fills the composer for the student to check/edit rather than auto-sending.
  Text-to-speech uses native `speechSynthesis`; if the device has no installed Hausa
  voice, it reads the text with whatever default voice exists and says so in the UI,
  rather than silently mispronouncing without acknowledgment.
- **The "learn next" topic map is a small curated seed** (`frontend/src/lib/curriculum.ts`),
  not a full curriculum graph — enough to make one demo subject (WAEC Physics) feel
  concrete; extending it to more subjects/topics is future work.
- **Classroom LAN mode scales serially**, not in parallel: Ollama runs one model at a time
  on CPU, so simultaneous student requests queue behind each other.
