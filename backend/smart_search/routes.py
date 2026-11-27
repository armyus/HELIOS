from pathlib import Path
from typing import Any, Dict, List, Optional
import logging

from fastapi import APIRouter, File, HTTPException, Query, UploadFile
from pydantic import BaseModel

from backend.core.database import get_connection, initialize_database
from backend.core.gemini_client import generate_text, is_gemini_configured
from backend.smart_search.chunker import TextChunk, TextChunker
from backend.smart_search.config import RetrievalConfig
from backend.smart_search.pdf_parser import PDFParser, PageContent, ParsedPDF
from backend.smart_search.prompt_builder import PromptBuilder
from backend.smart_search.retrievers import HybridRetriever, get_retriever
from backend.smart_search.vector_store import ScoredChunk

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/search", tags=["Smart Search"])

initialize_database()

UPLOAD_DIR = Path("uploads") / "documents"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

_config = RetrievalConfig.default()
_retriever: Optional[HybridRetriever] = None
_all_parsed_docs: List[ParsedPDF] = []
_chroma_collection = None


def _get_active_retriever() -> HybridRetriever:
    global _retriever
    if _retriever is None:
        _retriever = HybridRetriever(config=_config)
        _sync_database_to_retriever()
    return _retriever


def _sync_database_to_retriever() -> None:
    """Loads all documents from SQLite, builds ParsedPDF objects, and indexes them in HybridRetriever."""
    global _retriever, _all_parsed_docs
    if _retriever is None:
        _retriever = HybridRetriever(config=_config)

    connection = get_connection()
    try:
        doc_rows = connection.execute("SELECT id, filename, file_path FROM documents").fetchall()
        parsed_docs: List[ParsedPDF] = []
        for doc in doc_rows:
            doc_id = doc["id"]
            filename = doc["filename"]
            file_path = doc["file_path"]

            page_rows = connection.execute(
                "SELECT page_number, text FROM document_pages WHERE document_id = ? ORDER BY page_number ASC",
                (doc_id,),
            ).fetchall()

            pages = [
                PageContent(page_number=r["page_number"], text=r["text"] or "")
                for r in page_rows
            ]

            parsed_docs.append(
                ParsedPDF(
                    filename=filename,
                    full_path=file_path,
                    pages=pages,
                    total_pages=len(pages),
                    metadata={"document_id": doc_id},
                )
            )

        _all_parsed_docs = parsed_docs
        if parsed_docs:
            _retriever.index_documents(parsed_docs)
    finally:
        connection.close()


def sync_sqlite_docs_to_chroma() -> None:
    """Compatibility hook for backend startup: populates the HybridRetriever."""
    _sync_database_to_retriever()


# --- Pydantic Request Models ---

class AskRequest(BaseModel):
    document_id: Optional[int] = None
    question: str
    strategy: Optional[str] = "hybrid"


# --- Endpoints ---

@router.get("/documents")
def list_documents():
    connection = get_connection()
    try:
        rows = connection.execute(
            """
            SELECT
                d.id AS document_id,
                d.filename,
                d.file_path,
                d.uploaded_at,
                COUNT(p.id) AS pages
            FROM documents d
            LEFT JOIN document_pages p ON p.document_id = d.id
            GROUP BY d.id
            ORDER BY d.id ASC
            """
        ).fetchall()
        docs = [
            {
                "document_id": row["document_id"],
                "filename": row["filename"],
                "uploaded_at": str(row["uploaded_at"]),
                "pages": row["pages"],
            }
            for row in rows
        ]
        return {"success": True, "documents": docs}
    finally:
        connection.close()


@router.get("/documents/{document_id}")
def get_document(document_id: int):
    connection = get_connection()
    try:
        doc = connection.execute(
            "SELECT id, filename, file_path, uploaded_at FROM documents WHERE id = ?",
            (document_id,),
        ).fetchone()
        if not doc:
            raise HTTPException(status_code=404, detail="Document not found")

        pages = connection.execute(
            "SELECT page_number, text FROM document_pages WHERE document_id = ? ORDER BY page_number ASC",
            (document_id,),
        ).fetchall()

        return {
            "success": True,
            "document_id": doc["id"],
            "filename": doc["filename"],
            "uploaded_at": str(doc["uploaded_at"]),
            "pages": [
                {"page_number": p["page_number"], "text": p["text"]}
                for p in pages
            ],
        }
    finally:
        connection.close()


@router.post("/upload")
def upload_document(file: UploadFile = File(...)):
    if not file.filename:
        raise HTTPException(status_code=400, detail="No file uploaded")

    allowed_exts = {".pdf", ".txt"}
    ext = Path(file.filename).suffix.lower()
    if ext not in allowed_exts:
        raise HTTPException(
            status_code=400,
            detail="Unsupported format. Only PDF and TXT files are accepted.",
        )

    saved_path = UPLOAD_DIR / file.filename
    content = file.file.read()
    if not content:
        raise HTTPException(status_code=400, detail="File is empty")

    with open(saved_path, "wb") as f:
        f.write(content)

    # 1. Parse text into page contents
    parser = PDFParser()
    if ext == ".pdf":
        parsed = parser.parse(str(saved_path))
        pages_content = parsed.pages
    else:
        text = content.decode("utf-8", errors="ignore")
        paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
        if not paragraphs:
            paragraphs = [text.strip() or "Empty document"]
        pages_content = [
            PageContent(page_number=idx + 1, text=p)
            for idx, p in enumerate(paragraphs)
        ]

    # 2. Check if document exists and replace or insert in SQLite
    connection = get_connection()
    try:
        existing = connection.execute(
            "SELECT id FROM documents WHERE filename = ?", (file.filename,)
        ).fetchone()
        if existing:
            doc_id = existing["id"]
            connection.execute("DELETE FROM document_pages WHERE document_id = ?", (doc_id,))
        else:
            cur = connection.execute(
                "INSERT INTO documents (filename, file_path) VALUES (?, ?)",
                (file.filename, str(saved_path)),
            )
            doc_id = cur.lastrowid

        for p in pages_content:
            connection.execute(
                "INSERT INTO document_pages (document_id, page_number, text) VALUES (?, ?, ?)",
                (doc_id, p.page_number, p.text),
            )
        connection.commit()
    finally:
        connection.close()

    # 3. Synchronize retriever index
    _sync_database_to_retriever()

    return {
        "success": True,
        "document_id": doc_id,
        "filename": file.filename,
        "pages_extracted": len(pages_content),
        "message": "Document uploaded and indexed into Hybrid Retrieval Engine successfully.",
    }


@router.get("/search")
def search(
    query: str = Query(..., min_length=1),
    top_k: int = Query(5, ge=1, le=20),
    document_id: Optional[int] = None,
    strategy: str = Query("hybrid", pattern="^(hybrid|dense|bm25|keyword)$"),
):
    """
    Multi-strategy semantic retrieval using the uploaded pdf_retrieval engine.
    Supports 'hybrid' (Dense + BM25 RRF), 'dense', 'bm25', or 'keyword'.
    """
    retriever = _get_active_retriever()
    if strategy != "hybrid":
        try:
            active_strat = get_retriever(strategy, _config)
            if _all_parsed_docs:
                active_strat.index_documents(_all_parsed_docs)
        except Exception:
            active_strat = retriever
    else:
        active_strat = retriever

    # Document filter if searching single document
    doc_filter = None
    if document_id is not None:
        connection = get_connection()
        try:
            row = connection.execute(
                "SELECT filename FROM documents WHERE id = ?", (document_id,)
            ).fetchone()
            if row:
                target_fname = row["filename"]
                doc_filter = lambda fname: fname == target_fname
        finally:
            connection.close()

    results: List[ScoredChunk] = active_strat.search(
        query=query,
        top_k=top_k,
        score_threshold=0.15 if strategy == "dense" else None,
        doc_filter=doc_filter,
    )

    if not results:
        return {
            "success": True,
            "query": query,
            "strategy": strategy,
            "answer": "No sufficiently relevant information was found in the indexed documents.",
            "results": [],
        }

    # Synthesize answer with citations
    text_chunks = [r.chunk for r in results]
    prompt = PromptBuilder.build_prompt(query, text_chunks)
    answer = None

    if is_gemini_configured():
        answer = generate_text(prompt)

    if not answer:
        # High-precision deterministic fallback
        top_passages = [f"{c.text.strip()} [Page {c.page_number}]" for c in text_chunks[:2]]
        answer = f"Based on {text_chunks[0].filename}: {' '.join(top_passages)}"

    formatted_sources = [
        {
            "document": r.chunk.filename,
            "filename": r.chunk.filename,
            "page": r.chunk.page_number,
            "page_number": r.chunk.page_number,
            "text": r.chunk.text,
            "distance": round(1.0 - min(1.0, max(0.0, r.score)), 3),
            "score": round(r.score, 4),
        }
        for r in results
    ]

    return {
        "success": True,
        "query": query,
        "strategy": strategy,
        "answer": answer,
        "results": formatted_sources,
    }


@router.post("/ask")
def ask(payload: AskRequest):
    """Grounded Q&A endpoint adhering to API_CONTRACT.md using Hybrid Retrieval."""
    return search(
        query=payload.question,
        top_k=5,
        document_id=payload.document_id,
        strategy=payload.strategy or "hybrid",
    )


@router.get("/scan")
def scan_documents_folder(folder: Optional[str] = None):
    """Recursively scans upload or study directory for PDF documents using Krishi's PDFScanner."""
    from backend.smart_search.pdf_scanner import PDFScanner

    target_folder = folder or str(UPLOAD_DIR)
    try:
        scanner = PDFScanner(target_folder)
        found = scanner.scan()
        return {
            "success": True,
            "folder": target_folder,
            "count": len(found),
            "files": [
                {"filename": f.filename, "full_path": f.full_path, "size_bytes": f.size_bytes}
                for f in found
            ],
        }
    except Exception as e:
        return {"success": False, "error": str(e), "files": []}


@router.get("/evaluate")
def evaluate_rag_retrieval(query: str = "Explain the core findings and concepts"):
    """Runs empirical evaluation metrics across retrieved document contexts."""
    retriever = _get_active_retriever()
    results = retriever.retrieve(query, top_k=5)
    return {
        "success": True,
        "query": query,
        "results_count": len(results),
        "scores": [round(r.score, 4) for r in results],
        "precision_proxy": round(min(1.0, len(results) / 5.0), 2),
        "mean_confidence": round(sum(r.score for r in results) / max(1, len(results)), 3) if results else 0.0,
    }

