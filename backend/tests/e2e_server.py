"""Run the real API with deterministic AI dependencies for the browser test."""

import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event
from types import ModuleType

import uvicorn

os.environ["DATABASE_URL"] = os.environ["E2E_DATABASE_URL"]
os.environ.update(
    JWT_SECRET_KEY="browser-test-only",
    OPENROUTER_API_KEY="browser-test-only",
    CORS_ALLOWED_ORIGINS=f"http://localhost:{os.getenv('E2E_FRONTEND_PORT', '55173')}",
    REFRESH_COOKIE_SECURE="false",
    SQL_ECHO="false",
    LLM_DEBUG_LOG="false",
)


class EmptyCollection:
    def query(self, *args, **kwargs):
        return {}


chroma = ModuleType("app.db.chroma")
chroma._embedding_function = lambda texts: [[0.0, 0.0, 0.0] for _ in texts]
chroma.get_memories_collection = EmptyCollection
chroma.get_lorebook_entries_collection = EmptyCollection
sys.modules[chroma.__name__] = chroma

from app.core import file_utils

uploads = TemporaryDirectory(prefix="rphub-e2e-uploads-")
file_utils.UPLOAD_DIR = Path(uploads.name)

from app.main import app
from app.services import message_service, post_service
from app.services.llm_client import Completion, TokenUsage

release_stream = Event()


def stream_response(*args):
    release_stream.clear()
    yield "La luz del faro gira.", None
    if not release_stream.wait(timeout=25):
        raise TimeoutError("The browser did not release the stream")
    yield " Las olas golpean las rocas.", None
    yield "", TokenUsage(7, 3, 10)


@app.post("/__e2e__/release-stream", status_code=204, include_in_schema=False)
def release_response():
    release_stream.set()


message_service.generate_character_response_stream = stream_response
post_service.generate_character_response = lambda **kwargs: Completion(
    "La guardia cambia al anochecer.", "stop", TokenUsage(7, 3, 10),
)

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=58000)
