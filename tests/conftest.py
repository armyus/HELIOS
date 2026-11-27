"""
conftest.py – runs BEFORE any module is imported by pytest.
Sets all env-vars that guard expensive model loading so tests are fast.
"""
import os

# Skip SentenceTransformer load → use fast hash-based embeddings
os.environ.setdefault("HELIOS_FAST_EMBEDDINGS", "1")

# Skip Gemini API calls → return deterministic mock answers
os.environ.setdefault("HELIOS_MOCK_GEMINI", "1")

# Skip Whisper model load → return synthetic transcript
os.environ.setdefault("HELIOS_SKIP_WHISPER", "1")

# Keep HuggingFace offline → no network calls during testing
os.environ.setdefault("HF_HUB_OFFLINE", "1")
