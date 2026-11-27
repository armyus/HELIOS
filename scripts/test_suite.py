import requests
import json
import sys

BASE_URL = "http://127.0.0.1:8000"

def test_api():
    print("Testing HELIOS API with Real Ingested Test Data...")
    
    # 1. Health
    r = requests.get(f"{BASE_URL}/health")
    print("1. Health:", r.status_code, r.json())
    assert r.status_code == 200
    
    # 2. Documents List
    r = requests.get(f"{BASE_URL}/api/search/documents")
    docs = r.json().get("documents", [])
    print(f"2. Smart Search Docs List: Found {len(docs)} documents")
    assert len(docs) >= 7
    first_doc_id = docs[0]["document_id"]
    
    # 3. Hybrid Search
    r = requests.get(f"{BASE_URL}/api/search/search", params={"query": "neural network backpropagation gradient descent", "strategy": "hybrid"})
    print("3. Hybrid Search:", r.status_code, f"Matches: {len(r.json().get('results', []))}")
    assert r.status_code == 200
    
    # 4. Data Storyteller
    r = requests.post(f"{BASE_URL}/api/data/document-story", json={"document_id": first_doc_id})
    print("4. PDF Data Story:", r.status_code, f"Pages: {r.json().get('total_pages')}, Words: {r.json().get('total_words')}")
    assert r.status_code == 200
    
    # 5. Topic Clusters
    r = requests.get(f"{BASE_URL}/api/data/document-clusters")
    print("5. Topic Clusters:", r.status_code, f"Clusters: {r.json().get('total_clusters')}")
    assert r.status_code == 200
    
    # 6. Tabular Datasets
    r = requests.get(f"{BASE_URL}/api/data/list")
    datasets = r.json().get("datasets", [])
    print(f"6. Tabular Datasets: Found {len(datasets)} datasets")
    assert len(datasets) >= 2
    
    # Analyze first dataset
    r = requests.post(f"{BASE_URL}/api/data/analyze", json={"dataset_id": datasets[0]["dataset_id"]})
    print("   Dataset Analyze:", r.status_code, f"Rows: {r.json().get('summary', {}).get('rows')}")
    assert r.status_code == 200
    
    # 7. Quiz Master (Generation on MIT Slide doc)
    r = requests.post(f"{BASE_URL}/api/quiz/generate", json={"document_id": first_doc_id, "question_count": 3, "difficulty": "medium", "type": "mcq"})
    print("7. Quiz Master Generate:", r.status_code, f"Questions: {len(r.json().get('questions', []))}")
    assert r.status_code == 200
    
    # 8. Brain Map Graph Extraction
    r = requests.post(f"{BASE_URL}/api/brainmap/generate", json={"focus_topic": "Deep Learning Architectures"})
    nodes = r.json().get("nodes", [])
    triples = r.json().get("triples", [])
    print(f"8. Brain Map: Generated {len(nodes)} nodes, {len(triples)} triples")
    assert r.status_code == 200
    
    # 9. Lecture Sync List
    r = requests.get(f"{BASE_URL}/api/lecture/list")
    print("9. Lecture Sync List:", r.status_code, f"Lectures count: {len(r.json().get('lectures', []))}")
    assert r.status_code == 200
    
    print("\nALL 5 ENGINES TESTED AND OPERATIONAL!")

if __name__ == "__main__":
    test_api()
