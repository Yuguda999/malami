"""FastAPI API for malami (backend). API-only — the PWA frontend runs on its own
server and calls these endpoints. All inference is local (Ollama); no outbound internet."""
from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import config, services

app = FastAPI(title="malami API", description="Offline Hausa Study Buddy — backend", version="0.2.0")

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
# Mounted LAST so it never shadows the /api/* routes above. Only active when
# MALAMI_SERVE_STATIC=1 (see scripts/classroom_mode.sh) and the frontend has been built.
if config.SERVE_STATIC:
    _dist = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
    if _dist.is_dir():
        app.mount("/", StaticFiles(directory=str(_dist), html=True), name="pwa")
