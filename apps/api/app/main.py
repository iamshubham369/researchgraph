from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.db.seed import seed_demo_workspace
from app.db.session import init_db, session_scope
from app.routes.agents import router as agents_router
from app.routes.chat import router as chat_router
from app.routes.events import router as events_router
from app.routes.experiments import router as experiments_router
from app.routes.export import router as export_router
from app.routes.graph import router as graph_router
from app.routes.sources import router as sources_router
from app.routes.workspaces import router as workspaces_router


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    with session_scope() as session:
        seed_demo_workspace(session)
    yield


app = FastAPI(title="ResearchGraph API", version="0.1.0", lifespan=lifespan)

DEFAULT_CORS_ORIGINS = [
    "https://researchgraph-one.vercel.app",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]

extra_origins = [
    origin.strip().rstrip("/")
    for origin in settings.cors_origins.split(",")
    if origin.strip()
]
allowed_origins = list(dict.fromkeys([*DEFAULT_CORS_ORIGINS, *extra_origins]))

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(workspaces_router)
app.include_router(graph_router)
app.include_router(sources_router)
app.include_router(events_router)
app.include_router(chat_router)
app.include_router(agents_router)
app.include_router(experiments_router)
app.include_router(export_router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "researchgraph-api"}
