from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.lecture_sync.router import router as lecture_router
from backend.core.database import initialize_database
from backend.smart_search.routes import router as smart_search_router
from backend.data_storyteller.router import router as data_storyteller_router
from backend.brain_map.routes import router as brain_map_router


app = FastAPI(title="HELIOS API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

initialize_database()

app.include_router(lecture_router)
app.include_router(smart_search_router)
app.include_router(data_storyteller_router)
app.include_router(brain_map_router)

@app.get("/")
def root():
    return {"message": "HELIOS API is running!"}