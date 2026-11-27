import json
import re
import socket
from typing import Any, Optional

from backend.core.config import GEMINI_API_KEY

DEFAULT_GEMINI_MODEL = "gemini-3.8-flash"
_internet_checked = False
_has_internet_for_gemini = False


def _check_internet() -> bool:
    global _internet_checked, _has_internet_for_gemini
    if _internet_checked:
        return _has_internet_for_gemini
    try:
        # Quick 1.0-second check to see if external DNS resolves
        socket.getaddrinfo("generativelanguage.googleapis.com", 443, timeout=1.0)
        _has_internet_for_gemini = True
    except Exception:
        _has_internet_for_gemini = False
    _internet_checked = True
    return _has_internet_for_gemini


def is_gemini_configured() -> bool:
    return bool(GEMINI_API_KEY and GEMINI_API_KEY.strip() and _check_internet())


def generate_text(prompt: str, model: str = DEFAULT_GEMINI_MODEL) -> Optional[str]:
    """
    Calls the Gemini Interactions API via `google-genai` using `gemini-3.8-flash`.
    Returns None gracefully if GEMINI_API_KEY is not configured or on network/API error,
    allowing callers to fall back instantly to local deterministic/extractive pipelines.
    """
    if not is_gemini_configured():
        return None

    try:
        from google import genai

        client = genai.Client(api_key=GEMINI_API_KEY)
        interaction = client.interactions.create(
            model=model,
            input=prompt,
        )
        text = getattr(interaction, "output_text", None)
        return text.strip() if text else None
    except Exception:
        return None


def generate_json(prompt: str, model: str = DEFAULT_GEMINI_MODEL) -> Optional[Any]:
    """
    Calls Gemini and extracts a parsed JSON object/array from its response text.
    """
    raw = generate_text(prompt, model=model)
    if not raw:
        return None

    cleaned = re.sub(
        r"^```(?:json)?\s*|\s*```$",
        "",
        raw.strip(),
        flags=re.IGNORECASE | re.DOTALL,
    )
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        match = re.search(r"(\{.*\}|\[.*\])", cleaned, flags=re.DOTALL)
        if match:
            try:
                return json.loads(match.group(1))
            except json.JSONDecodeError:
                return None
    return None
