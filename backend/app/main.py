from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import logging

from app.core.exceptions import AppException
from app.core.exception_handlers import app_exception_handler
from app.core.middlewares import LoggingMiddleware, RequestIDMiddleware

app = FastAPI(title="RPHub.ai API")

app.add_exception_handler(AppException, app_exception_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173", 
        "http://192.168.1.2:5173", 
        "http://192.168.1.5:5173", 
        "http://192.168.1.6:5173", 
        "http://192.168.1.7:5173"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(LoggingMiddleware)
app.add_middleware(RequestIDMiddleware)

from app.api import auth, users, personas, characters, tags, lorebooks, chats, posts, models, scenarios
app.include_router(auth.router, prefix="/api/auth")
app.include_router(users.router, prefix="/api/users")
app.include_router(personas.router, prefix="/api/personas")
app.include_router(characters.router, prefix="/api/characters")
app.include_router(tags.router, prefix="/api/tags")
app.include_router(lorebooks.router, prefix="/api/lorebooks")
app.include_router(chats.router, prefix="/api/chats")
app.include_router(models.router, prefix="/api/models")
app.include_router(posts.router, prefix="/api")
app.include_router(scenarios.router, prefix="/api/scenarios")

import os
from fastapi.staticfiles import StaticFiles

# Crear carpeta de subidas por si no existe
os.makedirs("uploads", exist_ok=True)
# Servir la carpeta estáticamente
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")
