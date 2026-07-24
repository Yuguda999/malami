"""Thin async wrapper over the `ollama` package. One place that knows about Ollama,
so services stay model-agnostic and tests can mock this module cleanly."""
from __future__ import annotations

from ollama import AsyncClient

from . import config

_client: AsyncClient | None = None


def _get_client() -> AsyncClient:
    global _client
    if _client is None:
        _client = AsyncClient(host=config.OLLAMA_HOST, timeout=config.REQUEST_TIMEOUT)
    return _client


async def chat(
    model: str,
    system: str | None,
    user: str,
    images: list[bytes] | None = None,
) -> str:
    """Single-turn chat. `images` are raw bytes (Ollama accepts bytes/base64/path)."""
    messages: list[dict] = []
    if system:
        messages.append({"role": "system", "content": system})
    user_msg: dict = {"role": "user", "content": user}
    if images:
        user_msg["images"] = images
    messages.append(user_msg)

    resp = await _get_client().chat(
        model=model,
        messages=messages,
        options=config.GEN_OPTIONS,
    )
    return resp["message"]["content"].strip()


async def list_models() -> list[str]:
    """Model names currently installed in local Ollama. Only touches localhost."""
    resp = await _get_client().list()
    names: list[str] = []
    for m in resp.get("models", []):
        # ollama-python returns objects/dicts with a `model` (or legacy `name`) field.
        name = getattr(m, "model", None) or (m.get("model") if isinstance(m, dict) else None) \
            or (m.get("name") if isinstance(m, dict) else None)
        if name:
            names.append(name)
    return names
