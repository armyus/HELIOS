import os
import shutil
import sqlite3
from pathlib import Path
from backend.core.database import get_connection, initialize_database
from backend.smart_search.routes import _extract_pages, _get_chroma_collection

initialize_database()

TEST_DATA_DIR = Path("HELIOS_TEST_DATA")
DOCS_DIR = TEST_DATA_DIR / "Lecture_Slides"
LABS_DIR = TEST_DATA_DIR / "MIT_Labs"
CSV_FILE = TEST_DATA_DIR / "MIT_resources.csv"

UPLOAD_DOCS_DIR = Path("uploads") / "documents"
UPLOAD_DATASETS_DIR = Path("uploads") / "datasets"
UPLOAD_LECTURES_DIR = Path("uploads") / "lectures"

UPLOAD_DOCS_DIR.mkdir(parents=True, exist_ok=True)
UPLOAD_DATASETS_DIR.mkdir(parents=True, exist_ok=True)
UPLOAD_LECTURES_DIR.mkdir(parents=True, exist_ok=True)

def ingest_all():
    conn = get_connection()
    collection = _get_chroma_collection()
    
    # Wipe existing tables cleanly to re-ingest with correct page integers
    conn.execute("DELETE FROM document_pages")
    conn.execute("DELETE FROM documents")
    conn.execute("DELETE FROM datasets")
    conn.commit()
    
    print("=== 1. INGESTING SLIDE & PAPER PDFS ===")
    pdf_files = list(DOCS_DIR.glob("*.pdf"))
    total_embedded = 0
    
    for pdf_path in pdf_files:
        original_filename = pdf_path.name
        dest_path = UPLOAD_DOCS_DIR / original_filename
        shutil.copyfile(pdf_path, dest_path)
        contents = dest_path.read_bytes()
        
        print(f"Parsing {original_filename} ({len(contents)/1024/1024:.2f} MB)...")
        pages = _extract_pages(dest_path, ".pdf", contents)
        print(f"  Extracted {len(pages)} pages.")
        
        cur = conn.execute("INSERT INTO documents (filename, file_path) VALUES (?, ?)", (original_filename, str(dest_path)))
        doc_id = cur.lastrowid
        
        valid_pages = []
        for p in pages:
            p_num = int(p["page"])
            p_text = (p["text"] or "").strip()
            conn.execute("INSERT INTO document_pages (document_id, page_number, text) VALUES (?, ?, ?)", (doc_id, p_num, p_text))
            if p_text:
                valid_pages.append((p_num, p_text))
                
        conn.commit()
        
        if collection is not None and valid_pages:
            batch_size = 40
            for i in range(0, len(valid_pages), batch_size):
                chunk = valid_pages[i:i+batch_size]
                ids = [f"{doc_id}-{item[0]}" for item in chunk]
                texts = [item[1] for item in chunk]
                metas = [{"document_id": int(doc_id), "page_number": int(item[0]), "filename": original_filename} for item in chunk]
                try:
                    collection.upsert(ids=ids, documents=texts, metadatas=metas)
                    total_embedded += len(ids)
                except Exception as e:
                    print(f"  Chroma error for {original_filename}: {e}")
                    
        print(f"  Successfully ingested and embedded {original_filename} (Doc ID: {doc_id})")

    print("\n=== 2. INGESTING TABULAR LAB DATASETS ===")
    datasets_to_ingest = [
        CSV_FILE,
        LABS_DIR / "xtra_labs" / "llm_finetune" / "benchmark.csv"
    ]
    for ds_path in datasets_to_ingest:
        if not ds_path.exists():
            continue
        original_filename = ds_path.name
        dest_path = UPLOAD_DATASETS_DIR / original_filename
        shutil.copyfile(ds_path, dest_path)
        
        cur = conn.execute("INSERT INTO datasets (filename, file_path) VALUES (?, ?)", (original_filename, str(dest_path)))
        dataset_id = cur.lastrowid
        conn.commit()
        print(f"  Ingested dataset: {original_filename} (ID: {dataset_id})")

    conn.close()
    print(f"\nIngestion complete! Total Chroma documents: {collection.count() if collection else 0}")

if __name__ == "__main__":
    ingest_all()
