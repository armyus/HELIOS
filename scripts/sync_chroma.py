import os
import sys
from backend.core.database import get_connection
from backend.smart_search.routes import _get_chroma_collection

conn = get_connection()
col = _get_chroma_collection()

docs = conn.execute("SELECT id, filename FROM documents").fetchall()
print(f"Total documents found in SQLite: {len(docs)}")

total_embedded = 0
for d in docs:
    doc_id = d["id"]
    filename = d["filename"]
    pages = conn.execute(
        "SELECT page_number, text FROM document_pages WHERE document_id = ? ORDER BY page_number ASC",
        (doc_id,)
    ).fetchall()
    
    valid = [(p["page_number"], (p["text"] or "").strip()) for p in pages if (p["text"] or "").strip()]
    print(f"  Doc {doc_id}: {filename} -> {len(valid)} readable pages")
    
    batch_size = 40
    for i in range(0, len(valid), batch_size):
        chunk = valid[i:i+batch_size]
        ids = [f"{doc_id}-{p[0]}" for p in chunk]
        texts = [p[1] for p in chunk]
        metas = [
            {"document_id": int(doc_id), "page_number": int(p[0]), "filename": filename}
            for p in chunk
        ]
        col.upsert(ids=ids, documents=texts, metadatas=metas)
        total_embedded += len(ids)

conn.close()
print(f"\nEmbedding complete!")
print(f"Total pages newly embedded: {total_embedded}")
print(f"Total records in Chroma collection: {col.count()}")
