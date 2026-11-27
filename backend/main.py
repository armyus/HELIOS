from fastapi import FastAPI
from backend.lecture_sync.router import router as lecture_router

from backend.core.database import initialize_database
from backend.smart_search.routes import router as smart_search_router


from backend.data_storyteller.router import router as data_storyteller_router


app = FastAPI(title="HELIOS API")

#Register Lecturee Sync endpoints
app.include_router(lecture_router)

initialize_database()

app.include_router(smart_search_router)


app.include_router(data_storyteller_router)


@app.get("/")
def root():
    return{"message": "HELIOS API is running!"}