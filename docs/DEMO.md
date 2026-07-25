# malami — Judge Demo Script

Target: ~5 minutes. Prove the pipeline works **end-to-end, offline, in Hausa** — and that
it's a structured learning companion, not a chatbot.

## Before the demo
```bash
bash backend/scripts/pull_models.sh                       # once, with internet (Gemma models)
bash frontend/scripts/fetch_whisper.sh                     # once, with internet (offline voice-in, optional)
bash backend/scripts/fetch_yarngpt.sh                      # once, with internet (real Hausa voice-out, optional/heavy)
bash backend/scripts/classroom_mode.sh                     # builds + serves API+PWA on :8000, LAN-bound
```
Open `http://localhost:8000` on the presenting laptop. Have a second phone ready on the
same WiFi to join live during the classroom-mode beat.
(Standard single-device dev mode still works too: `uvicorn ... --port 8000` +
`cd frontend && npm run dev`, see `README.md`.)

> Optional dramatic beat: disconnect Wi-Fi/uplink now (keep local WiFi/hotspot on).
> Everything below still works — that's the whole point.

## 1. The story (20s)
"A student in Zaria has a physics/math exam. Textbook is in English, school internet is
down. Her teacher opens malami on the class laptop — no cloud — and the whole class joins
from their own phones over the laptop's local WiFi."

## 2. Home screen — not a chat box (15s)
Point out: no chat thread on open. Action cards — Tambaya, Hoto, Gwaji, Fassara — plus
quick example chips. "This is deliberately not another chatbot — every prior Gemma
hackathon entry we looked at that used an open chat UI blended together for judges."

## 3. Agentic routing + streamed structured lesson (60s)
- Click **Gwada misali** → `Solve 2x + 5 = 11` (or type it), leave mode on free-form ask.
- Narrate while it streams: "Gemma classifies this as a solvable problem — for obvious
  math it skips the router call entirely for speed — then the lesson **streams in
  section-by-section**: explanation first, then each step as it's generated, then the
  answer, terms, and a self-quiz. You're reading the first line while it's still writing
  the rest."
- Expect a **structured lesson card** that fills in live, not a paragraph: step-by-step
  Hausa working ending at **`x = 3`**, key terms with English kept in `()`, common
  mistakes, and a 2-question mini self-quiz at the bottom.
- Type an answer into the mini-quiz's answer box → **Duba amsata** → instant graded
  feedback (correct/incorrect + a line of Hausa feedback) — this is `/api/grade`, not just
  a reveal-the-answer button.

## 3b. Follow-up in context (20s)
- Under the lesson card, use the **"Ci gaba da tambaya"** (continue asking) box: type a
  follow-up like `me ya sa muka cire 5?` (why did we subtract 5?).
- The answer streams in under the card and **remembers the lesson** — the prior question,
  steps, and answer are passed to Gemma as context. Shows it's a continuable companion,
  not a one-shot card. (The main composer still starts a fresh topic — follow-ups stay
  attached to their lesson.)

## 4. Mastery bar + "learn next" (20s)
- Point at the mastery bar and % under the quiz — it updates from the grading loop.
- Click **Koyi na gaba** → jumps into the next topic **Gemma itself suggested** for this
  lesson (no hardcoded curriculum) — shows the loop keeps going past one question.
- Optional: ask a **university-level** question (e.g. `Explain eigenvalues of a linear
  transformation`) to show the same app auto-adapting depth/vocabulary for a uni student —
  no toggle, Gemma infers the level from the question.

## 5. Classroom LAN mode — the "wow" moment (45s)
- Click **Bude aji** in the header → full-screen QR + LAN URL.
- On the second phone (same WiFi, no data plan), scan the QR → malami opens in its browser
  — no app install.
- Ask a different question from the phone; both devices work off the same laptop, no
  internet uplink required. "One teacher's laptop is now serving a whole classroom."

## 6. Translation + quiz-on-demand (30s)
- Fassara tab: `The sun gives us light and heat.`, **Turanci → Hausa** → Boko (Latin)
  Hausa output, e.g. `Sun ya kai mana haske da zafi.`
- Gwaji tab: topic `photosynthesis` → 3 Hausa questions, each gradable the same way.
- Honest note: isolated technical *terms* (e.g. "gravity") translate unreliably on 4B
  models — use full sentences in the demo.

## 7. Photo → structured Hausa (30s)  ← the multimodal moment
- Upload a photo of a textbook paragraph or labelled diagram via **Daukar hoto**.
- Expect Gemma to read the image and explain it in Hausa (slower on CPU — narrate the
  "yana tunani…" spinner: "this is running entirely on the laptop's CPU").

## 8. Voice — best-effort, said honestly (20s)
- Tap the mic in the composer, ask a short question in Hausa, let it transcribe.
- Narrate honestly: "Speech-to-text runs on-device via a WASM Whisper model — deliberately
  not the browser's built-in speech API, which is actually cloud-based in most browsers
  and would break our offline story. The model + runtime are served from this laptop
  (`/models`, `/ort`) — no CDN, works with Wi-Fi off, even on the LAN-joined phones. Hausa
  is a low-resource language for Whisper too, so we show the transcript for the student to
  check before sending, rather than auto-firing it." Tap the speaker icon on an answer to
  hear it read back — if the optional **YarnGPT** service is installed (`fetch_yarngpt.sh`)
  it's a real Nigerian-accent **Hausa voice** (a Nigerian-built model); otherwise it falls
  back to the browser's `speechSynthesis` (which says on-screen when it has no Hausa voice
  rather than mispronouncing silently).

## 9. Impact & honesty (20s)
- Impact: local-language, structured tutoring that scales to a classroom, not a device;
  works in low-connectivity settings.
- Limits: CPU inference is slow; 4B models trade some quality for on-device size; classroom
  mode is serial on CPU (fine for a handful of phones, not production scale); the "learn
  next" topic map is a small seed, not a full curriculum. No fine-tuning — pure prompting +
  structured output + an agentic router.

## Fallback if a model is slow / cold
Pre-warm before judges arrive by running steps 3–7 once (first call loads the model into
RAM; first voice use downloads the Whisper weights once, then it's cached).
