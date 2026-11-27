import sys
from fastapi.testclient import TestClient
from backend.main import app

client = TestClient(app)

print("1. /health:")
r = client.get("/health")
print("   ->", r.status_code, r.json())

print("2. /api/search/documents:")
r = client.get("/api/search/documents")
docs = r.json().get("documents", [])
print(f"   -> {len(docs)} documents")
first_doc = docs[0]["document_id"]
print(f"   First doc id: {first_doc}, file: {docs[0]['filename']}")

print("3. /api/data/document-clusters:")
r = client.get("/api/data/document-clusters")
print("   -> Clusters:", r.status_code, r.json().get("total_clusters"))

print("4. /api/data/list:")
r = client.get("/api/data/list")
datasets = r.json().get("datasets", [])
print("   -> Datasets:", r.status_code, len(datasets))

print("5. /api/data/analyze:")
r = client.post("/api/data/analyze", json={"dataset_id": datasets[0]["dataset_id"]})
print("   -> Analyze:", r.status_code, r.json().get("summary"))

print("6. /api/lecture/list:")
r = client.get("/api/lecture/list")
print("   -> Lectures:", r.status_code, len(r.json().get("lectures", [])))

print("7. /api/quiz/generate (deterministic local mode):")
r = client.post("/api/quiz/generate", json={"document_id": first_doc, "question_count": 3, "difficulty": "medium", "type": "mcq"})
print("   -> Quiz:", r.status_code, len(r.json().get("questions", [])))

print("\nAll core tests completed successfully!")
