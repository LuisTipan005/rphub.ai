from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import logging

from app.config import CORS_ALLOWED_ORIGINS
from app.core.exceptions import AppException
from app.core.exception_handlers import app_exception_handler
from app.core.middlewares import LoggingMiddleware, RequestIDMiddleware

@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield
    from app.services.message_service import interrupt_active_generations
    await run_in_threadpool(interrupt_active_generations)


app = FastAPI(title="RPHub.ai API", lifespan=lifespan)

app.add_exception_handler(AppException, app_exception_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Link"],
)
app.add_middleware(LoggingMiddleware)
app.add_middleware(RequestIDMiddleware)

from app.api import account_safety, auth, users, personas, characters, tags, lorebooks, chats, posts, models, scenarios, missions
app.include_router(auth.router, prefix="/api/auth")
app.include_router(users.router, prefix="/api/users")
app.include_router(account_safety.router, prefix="/api/account-safety")
app.include_router(personas.router, prefix="/api/personas")
app.include_router(characters.router, prefix="/api/characters")
app.include_router(tags.router, prefix="/api/tags")
app.include_router(lorebooks.router, prefix="/api/lorebooks")
app.include_router(chats.router, prefix="/api/chats")
app.include_router(models.router, prefix="/api/models")
app.include_router(posts.router, prefix="/api")
app.include_router(scenarios.router, prefix="/api/scenarios")
app.include_router(missions.router, prefix="/api/missions")

from app.core.file_utils import UPLOAD_DIR

# Misma carpeta donde file_utils guarda los archivos (backend/uploads), sin depender del cwd
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")
