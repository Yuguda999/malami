"""FastAPI API for malami (backend). API-only — the PWA frontend runs on its own
server and calls these endpoints. All inference is local (Ollama); no outbound internet."""
from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import config, services


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Prewarm in the BACKGROUND, not inline: blocking startup on it would refuse
    # connections until the ~30s CPU warm-up finished.
    task = asyncio.create_task(services.prewarm()) if config.PREWARM else None
    try:
        yield
    finally:
        if task and not task.done():
            task.cancel()


app = FastAPI(
    title="malami API",
    description="Offline study buddy for Nigerian students (English-first, Hausa code-switch) — backend",
    version="0.3.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---- request models ----------------------------------------------------------

class AskReq(BaseModel):
    text: str = Field(..., min_length=1)
    mode: str = "explain"  # explain | stepbystep


class TranslateReq(BaseModel):
    text: str = Field(..., min_length=1)
    direction: str = "auto"  # en2ha | ha2en | auto


class QuizReq(BaseModel):
    topic: str = Field(..., min_length=1)
    n: int = Field(3, ge=1, le=10)
    level: str = "secondary"


class CompanionReq(BaseModel):
    text: str = Field(..., min_length=1)


class GradeReq(BaseModel):
    question: str = Field(..., min_length=1)
    reference: str = Field(..., min_length=1)
    student_answer: str = Field(..., min_length=1)


class FollowupReq(BaseModel):
    context: str = ""
    question: str = Field(..., min_length=1)


class TTSReq(BaseModel):
    text: str = Field(..., min_length=1)
    # None => config default (Nigerian English voice); client overrides only for
    # Hausa-dominant text, e.g. a translation result.
    speaker: str | None = None
    lang: str | None = None


# ---- api ---------------------------------------------------------------------

@app.get("/api/health")
async def api_health():
    return await services.health()


@app.get("/api/join_info")
async def api_join_info():
    """Classroom LAN mode: join URL + QR (generated locally, no network) for students
    to scan-to-join over the same WiFi as the teacher's device."""
    return services.join_info()


@app.post("/api/ask")
async def api_ask(req: AskReq):
    try:
        answer = await services.ask(req.text, req.mode)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Ollama error: {e}") from e
    return {"answer_ha": answer}


@app.post("/api/translate")
async def api_translate(req: TranslateReq):
    try:
        return await services.translate(req.text, req.direction)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Ollama error: {e}") from e


@app.post("/api/quiz")
async def api_quiz(req: QuizReq):
    try:
        questions = await services.quiz(req.topic, req.n, req.level)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Ollama error: {e}") from e
    return {"questions": questions}


@app.post("/api/companion")
async def api_companion(req: CompanionReq):
    """Agentic entry point: Gemma routes intent, then dispatches to the right worker.
    Returns one normalized shape regardless of intent — the frontend renders it uniformly."""
    try:
        return await services.companion(req.text)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Ollama error: {e}") from e


@app.post("/api/companion/stream")
async def api_companion_stream(req: CompanionReq):
    """Streaming agentic entry point: newline-delimited JSON (NDJSON), one section dict per
    line, so the frontend renders each lesson section the instant it's ready."""
    import json

    async def gen():
        try:
            async for obj in services.companion_stream(req.text):
                yield json.dumps(obj, ensure_ascii=False) + "\n"
        except Exception as e:  # noqa: BLE001 — surface the error as a final NDJSON line
            yield json.dumps({"section": "error", "message": f"Ollama error: {e}"}, ensure_ascii=False) + "\n"

    return StreamingResponse(gen(), media_type="application/x-ndjson")


@app.post("/api/followup/stream")
async def api_followup_stream(req: FollowupReq):
    """Streamed plain-text follow-up on a lesson — the multi-turn continuation path.
    Prior lesson + earlier turns arrive in `context` so Gemma keeps the thread."""
    async def gen():
        try:
            async for piece in services.followup_stream(req.context, req.question):
                yield piece
        except Exception as e:  # noqa: BLE001
            yield f"\n[Error: {e}]"

    return StreamingResponse(gen(), media_type="text/plain; charset=utf-8")


class ExplainHausaReq(BaseModel):
    text: str = Field(..., min_length=1)


@app.post("/api/explain/hausa/stream")
async def api_explain_hausa_stream(req: ExplainHausaReq):
    """Student asked for a lesson section to be explained in Hausa. Streamed plain text —
    opt-in, so it never slows down the English card that renders by default."""
    async def gen():
        try:
            async for piece in services.explain_hausa_stream(req.text):
                yield piece
        except Exception as e:  # noqa: BLE001
            yield f"\n[Error: {e}]"

    return StreamingResponse(gen(), media_type="text/plain; charset=utf-8")


@app.post("/api/tts")
async def api_tts(req: TTSReq):
    """Optional Nigerian-accent TTS (YarnGPT). 503 if not installed — the frontend then falls
    back to the browser's speechSynthesis. Runs the blocking torch call off the event loop."""
    if not services.tts_available():
        raise HTTPException(status_code=503, detail="TTS not installed (see scripts/fetch_yarngpt.sh)")
    try:
        audio = await run_in_threadpool(services.synthesize_tts, req.text, req.speaker, req.lang)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"TTS error: {e}") from e
    return Response(content=audio, media_type="audio/wav")


@app.post("/api/grade")
async def api_grade(req: GradeReq):
    try:
        return await services.grade(req.question, req.reference, req.student_answer)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Ollama error: {e}") from e


@app.post("/api/vision")
async def api_vision(image: UploadFile = File(...), prompt: str = Form("")):
    data = await image.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty image upload.")
    if len(data) > config.MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image too large.")
    try:
        answer = await services.vision(data, prompt)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Ollama error: {e}") from e
    return {"answer_ha": answer}


# ---- classroom LAN mode: serve the built PWA on this same origin/port ---------
# Mounted LAST so it never shadows the /api/* routes above.
if config.SERVE_STATIC:
    _dist = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
    if _dist.is_dir():
        app.mount("/", StaticFiles(directory=str(_dist), html=True), name="pwa")
