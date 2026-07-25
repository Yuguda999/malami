# malami — an offline Gemma tutor that turns one laptop into a Hausa classroom

**Subtitle:** A structured, on-device learning companion for Northern Nigerian students — Gemma reads the exam question (typed, spoken, or photographed), code-switches naturally between English and Hausa, and serves a whole classroom over local WiFi with the internet switched off.

**Track:** Gemma for Local Languages & Literacy

---

## The problem

A student in Zaria has a physics exam tomorrow. Her textbook is in English — her thinking is in Hausa. The school WiFi is down, and a data plan is a luxury. Every "AI tutor" she can find needs the cloud, needs an account per phone, and answers in a chat thread she has to re-read to study from. None of it survives the moment she actually needs it: offline, in her language, under exam pressure.

Hausa is spoken by ~90 million people, yet it is critically under-served by digital tools. The gap is not just translation — it is a study tool that *works where the student is*: no internet, cheap Android phones, one shared laptop, and a language the frontier models still stumble in.

## What malami does

malami is deliberately **not another chatbot**. The student asks — or **snaps a photo of** — an exam question or topic, in **English or Hausa**, and Gemma itself decides what's needed: solve a problem, explain a concept, quiz the student, or translate. It hands back a **structured lesson card**: a plain explanation, key terms, worked steps, common mistakes, and a mini self-quiz — not a paragraph buried in a chat log. The student answers the quiz, gets graded instantly, watches a mastery bar move, and taps a Gemma-suggested "learn next" topic to keep going.

Then the differentiator: **classroom LAN mode** turns one teacher's laptop into an entire offline classroom. Students scan a QR code and join from their own phone browsers over the laptop's local WiFi — no install, no accounts, no internet uplink at all.

**Everything runs locally** via Ollama. It works when the school internet is down — which is the point.

## How Gemma is the core

Gemma is not a feature bolted on; it *is* the pipeline. malami runs **Gemma 4** on-device:

- **`gemma4:12b` (default)** — intent routing, tutoring, quiz generation, grading, English→Hausa, and **vision** (reading textbook photos), all on one model. Gemma 4 ships no 4B size (its variants are 12B / 26B / 31B), so 12B is its smallest, most deployable form.
- **`gemma3:4b` — a low-RAM tier**, selected with one env var (`MALAMI_TUTOR_MODEL=gemma3:4b`) for cheap CPU-only classroom laptops that can't hold a 12B model. It's wire-compatible — same prompts, same JSON contract, same endpoints — so a school runs Gemma 4 where the hardware allows and drops to 4B where it doesn't, with zero code change. *(The reference laptop in this repo is one such low-RAM box, so its walkthrough runs the 4B tier.)*
- **`translategemma:4b`** — a specialised Hausa→English translation model (Hausa is among its 55 languages).

Gemma does the work at four levels:

1. **Agentic routing.** Before any worker prompt runs, Gemma classifies the student's intent — `solve` / `explain` / `quiz` / `translate` — and the app dispatches accordingly (`services.py::route_intent`). A deterministic heuristic is the fallback, so one bad generation never breaks a live demo. Obvious math/quiz/translate inputs skip the router call entirely (`route_intent_fast`) — only genuinely ambiguous text pays for classification.

2. **Structured output, not prose.** Gemma emits the lesson as JSON sections that the UI renders as a card. `/api/companion/stream` streams those sections as NDJSON so the card fills in **section-by-section** — the student reads the first line while Gemma is still writing the rest. A brace-matching scanner (`_stream_json_objects`) harvests each JSON object from the token stream even when the model pretty-prints an array instead of clean NDJSON.

3. **Multimodal.** `/api/vision` sends a textbook photo straight to Gemma 4, which reads the page or diagram and explains it in Hausa — real on-device multimodal understanding, no OCR pipeline.

4. **A grading + mastery loop.** `/api/grade` scores the student's quiz answer with a line of Hausa feedback (not a reveal-the-answer button), driving a per-topic mastery bar; `/api/followup/stream` carries the prior lesson as context so follow-ups stay on-thread. The "learn next" topic is **Gemma-generated per lesson** — no hardcoded curriculum, so it works across subjects and levels. Level (secondary vs university) is **inferred from the phrasing**, not toggled — one prompt, no extra call.

## Code-switching as a correctness fix, not a style choice

This is our sharpest technical finding, and it maps exactly onto the track's "code-switch naturally" goal.

On-device Gemma reasons **correctly in English** but produces **wrong content** when forced to reason and write purely in Hausa — the 4B tier literally called an *equation* a "computer problem." Gemma 4 (12B) is markedly more fluent in Hausa, but the same failure mode still surfaces on harder content, and the app must stay correct on the 4B tier too. So our prompts keep the technical load — the math, the solving steps, the technical terms, the final answer — in **English**, where the model is right, and use **Hausa for explanation and framing**. `(equation)` stays in English in parentheses so the term is the one the student meets on the exam paper. This English-first doctrine is also exactly what makes the two model tiers wire-compatible.

The result: answers are **correct** because English carries the reasoning, and the delivery is Hausa where Hausa reads best. On top of the automatic one-line gloss, each section now has an opt-in **"Bayyana da Hausa"** action that streams a fuller Hausa *re-explanation* of that section — an explanation, not a sentence-by-sentence translation, letting the model re-say the idea its own way rather than track the English word-for-word (which is where its Hausa breaks down worst). Translation routing is split for the same reason: `ha→en` uses `translategemma:4b` (clean); `en→ha` routes through the Gemma tutor, because TranslateGemma tends to emit Ajami (Arabic-script) Hausa while Nigerian schools use Boko (Latin).

## Offline by construction

The only runtime traffic is frontend → backend → `localhost:11434` (Ollama) — all local. The React PWA caches its shell in a service worker; the "OFFLINE ✓" badge stays green with WiFi off. Voice is offline too, and on purpose: speech-to-text runs on-device via a WASM Whisper model (`@xenova/transformers`) served from the app's own origin (`/models`, `/ort`) — **not** the browser's `SpeechRecognition` API, which is cloud-based in most browsers and would silently break the offline story. Optional Hausa voice-out uses **YarnGPT2b**, a Nigerian-accent, Nigerian-built TTS model (Apache-2.0), served from the backend so LAN phones get audio too; without it, TTS falls back to the browser voice and *says on screen* when it has no Hausa voice rather than mispronouncing silently.

## The sprint challenges we hit

- **The model emits messy JSON under streaming.** Fixed with a brace-matching object scanner instead of line-splitting, so the structured card survives pretty-printed output.
- **Hausa-only reasoning was wrong, not just awkward.** Diagnosed the equation/"computer problem" failure and re-architected every prompt around English-reasoning / Hausa-delivery code-switching — turning a language limit into the track's stated goal.
- **Keeping it demo-fast on CPU.** `keep_alive=-1` plus a background prewarm at boot avoid cold-reload stalls; capped `num_predict` and tuned `num_thread` keep generations short and CPU-saturating; heuristic-first routing skips a whole model round-trip on obvious inputs.
- **One laptop, a whole class.** `classroom_mode.sh` serves the built PWA *and* the API on one port bound to `0.0.0.0`, generates the join QR locally (`/api/join_info`, no network), and works even off the laptop's own hotspot with no WAN uplink.

We did **no fine-tuning** — this is pure prompting, structured output, an agentic router, and multimodal input. That is the honest scope of a one-day sprint, and it is enough to make Gemma genuinely useful in a Hausa classroom with the internet off.

## Why it matters

malami is local-language, structured tutoring that scales to a **classroom, not a device**, and keeps working in exactly the low-connectivity settings where students are underserved today. It meets the student in her language, on the hardware she has, when the network she can't rely on is gone.

**Honest limits:** CPU inference is slow on first load and ~30s+ per image; the 4B tier trades some Hausa fluency for on-device size (Gemma 4 at 12B and larger variants improve it where hardware allows); classroom mode is serial on CPU — fine for a handful of phones, not production scale; isolated technical *terms* translate unreliably on smaller models. We surface each of these in the UI rather than hide them.

## Links

- **Code (public):** https://github.com/Yuguda999/malami
- **Demo:** see `docs/DEMO.md` for the 5-minute judge walkthrough / demo video.
- **Architecture:** `docs/architecture.md`
