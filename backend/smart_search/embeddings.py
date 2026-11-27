"""
Embeddings – V2: Local Embedding Generator

Wraps sentence-transformers to generate dense vector embeddings
for text chunks and search queries.

Set env var HELIOS_FAST_EMBEDDINGS=1 to skip model loading entirely and
use fast deterministic hash-based embeddings (for unit tests / CI).
"""

import os
from typing import List
import numpy as np

# Sentinel to distinguish "not yet tried" (None) from "tried and skipped" (_NO_MODEL)
_NO_MODEL = object()


class EmbeddingGenerator:
    """Generates dense vector embeddings using sentence-transformers."""

    DEFAULT_MODEL = "all-MiniLM-L6-v2"

    def __init__(self, model_name: str = DEFAULT_MODEL, device: str = "cpu"):
        self.model_name = model_name
        self.device = device
        self._model = None          # None = not yet tried; _NO_MODEL = tried, using fallback

    def _load_model(self):
        """Lazy load model. Sets self._model to _NO_MODEL sentinel when hash fallback is active."""
        # Already resolved (either real model or sentinel)
        if self._model is not None:
            return

        if os.getenv("HELIOS_FAST_EMBEDDINGS") == "1":
            self._model = _NO_MODEL  # mark as resolved → skip on future calls
            return

        try:
            os.environ.setdefault("HF_HUB_OFFLINE", "1")
            os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
            from sentence_transformers import SentenceTransformer
            self._model = SentenceTransformer(self.model_name, device=self.device)
        except Exception as e:
            import logging
            logging.getLogger(__name__).warning("SentenceTransformer load error: %s", e)
            self._model = _NO_MODEL  # use hash fallback

    def _hash_embed(self, text: str) -> np.ndarray:
        """Deterministic unit-vector from text hash — used as offline / test fallback."""
        h = hash(text)
        rng = np.random.RandomState(abs(h) % (2 ** 31))
        v = rng.randn(384).astype(np.float32)
        return v / (np.linalg.norm(v) + 1e-9)

    def embed_texts(self, texts: List[str], batch_size: int = 32, normalize: bool = True) -> np.ndarray:
        """
        Generates embeddings for a list of text strings.

        Returns:
            np.ndarray of shape (len(texts), embedding_dim) with dtype float32.
        """
        if not texts:
            return np.empty((0, 384), dtype=np.float32)

        self._load_model()

        if self._model is None or self._model is _NO_MODEL:
            # Deterministic offline fallback embedding (hash-based, reproducible)
            out = np.zeros((len(texts), 384), dtype=np.float32)
            for i, t in enumerate(texts):
                out[i] = self._hash_embed(t)
            return out

        embeddings = self._model.encode(
            texts,
            batch_size=batch_size,
            show_progress_bar=len(texts) > 50,
            normalize_embeddings=normalize,
            convert_to_numpy=True,
        )
        return embeddings.astype(np.float32)

    def embed_query(self, query: str, normalize: bool = True) -> np.ndarray:
        """
        Generates embedding for a single query string.

        Returns:
            np.ndarray of shape (embedding_dim,) with dtype float32.
        """
        self._load_model()

        if self._model is None or self._model is _NO_MODEL:
            return self._hash_embed(query)

        embedding = self._model.encode(
            query,
            normalize_embeddings=normalize,
            convert_to_numpy=True,
        )
        return embedding.astype(np.float32)
