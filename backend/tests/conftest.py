"""
Configuración común de los tests.

- Base de datos: SQLite en un archivo temporal, vaciada en cada test y con las claves
  foráneas activadas, como en PostgreSQL. No toca tu PostgreSQL.
  Para ejecutar los mismos tests sobre PostgreSQL, define TEST_DATABASE_URL apuntando
  a una base DESECHABLE: los tests borran y recrean todas sus tablas.
- ChromaDB: sustituido por un módulo falso (no descarga el modelo ONNX).
- LLM: sustituido por `fake_llm`, que no llama a OpenRouter.

Las variables de entorno se fijan ANTES de importar `app`, porque `app.config`
las lee (y valida) al importarse.
"""
import os
import sys
import tempfile
import types
import uuid
from dataclasses import dataclass, field

import pytest

_TMP_DIR = tempfile.mkdtemp(prefix="rphub-tests-")
os.environ.update(
    DATABASE_URL=os.environ.get("TEST_DATABASE_URL") or f"sqlite:///{os.path.join(_TMP_DIR, 'test.db')}",
    JWT_SECRET_KEY="test-secret-key",
    OPENROUTER_API_KEY="test-key",
    CORS_ALLOWED_ORIGINS="",
    REFRESH_COOKIE_SECURE="false",
    SQL_ECHO="false",
    LLM_DEBUG_LOG="false",
)


class _FakeCollection:
    """Imita la API de una colección de Chroma; las consultas no devuelven resultados."""

    def add(self, *args, **kwargs):
        pass

    upsert = update = delete = add

    def query(self, *args, **kwargs):
        return {}


_fake_chroma = types.ModuleType("app.db.chroma")
_fake_chroma._embedding_function = lambda texts: [[0.0, 0.0, 0.0] for _ in texts]
_fake_chroma.get_memories_collection = lambda: _FakeCollection()
_fake_chroma.get_lorebook_entries_collection = lambda: _FakeCollection()
sys.modules["app.db.chroma"] = _fake_chroma

from fastapi.testclient import TestClient  # noqa: E402
from sqlmodel import Session, SQLModel  # noqa: E402

from sqlalchemy import event  # noqa: E402

from app.db.postgres import engine  # noqa: E402


if engine.dialect.name == "sqlite":
    @event.listens_for(engine, "connect")
    def _enforce_foreign_keys(dbapi_connection, _record):
        """SQLite ignora las claves foráneas salvo que se activen. PostgreSQL siempre las
        comprueba, así que sin esto un borrado podría pasar los tests y fallar en producción."""
        dbapi_connection.execute("PRAGMA foreign_keys = ON")
from app.main import app  # noqa: E402
from app.models import *  # noqa: E402,F401,F403  (registra todas las tablas)
from app.models.character import Character, VisibilityEnum  # noqa: E402
from app.models.chat import Chat  # noqa: E402
from app.models.lorebook import Lorebook  # noqa: E402
from app.models.lorebook_entry import LorebookEntry  # noqa: E402
from app.models.persona import Persona  # noqa: E402
from app.models.scenario import Scenario  # noqa: E402
from app.services import message_service  # noqa: E402
from app.services.llm_client import TokenUsage  # noqa: E402

PASSWORD = "contraseña-segura-123"


@pytest.fixture(scope="session", autouse=True)
def _schema():
    SQLModel.metadata.drop_all(engine)
    SQLModel.metadata.create_all(engine)
    yield
    engine.dispose()


@pytest.fixture(autouse=True)
def db(_schema):
    """Base de datos limpia para cada test: vacía las tablas (mucho más rápido que recrearlas)."""
    yield
    with engine.begin() as conn:
        for table in reversed(SQLModel.metadata.sorted_tables):
            conn.execute(table.delete())


def _save(*objs) -> None:
    """Guarda con una sesión propia que se cierra al terminar: no deja conexiones abiertas.
    Los ids (uuid4) se generan al crear el objeto, así que siguen disponibles después."""
    with Session(engine, expire_on_commit=False) as s:
        s.add_all(objs)
        s.commit()


@pytest.fixture(autouse=True)
def _reset_rate_limits():
    """Cada test empieza con los contadores de rate limiting a cero."""
    from app.core.rate_limit import ALL_LIMITERS
    for limiter in ALL_LIMITERS:
        limiter.reset()
    yield


@pytest.fixture
def session():
    with Session(engine) as s:
        yield s


@dataclass
class TestUser:
    id: uuid.UUID
    email: str
    client: TestClient  # cliente propio: guarda la cookie de refresh y la cabecera Authorization
    access_token: str


def _login(client: TestClient, email: str) -> str:
    resp = client.post("/api/auth/login", json={"email": email, "password": PASSWORD})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


@pytest.fixture
def make_user():
    """Registra e inicia sesión con un usuario nuevo. Cada usuario tiene su propio TestClient."""
    clients = []

    def _make(name: str) -> TestUser:
        client = TestClient(app)
        clients.append(client)
        email = f"{name}@test.com"
        resp = client.post("/api/auth/register", json={"email": email, "username": name, "password": PASSWORD})
        assert resp.status_code == 200, resp.text
        token = _login(client, email)
        client.headers["Authorization"] = f"Bearer {token}"
        return TestUser(id=uuid.UUID(resp.json()["id"]), email=email, client=client, access_token=token)

    yield _make
    for c in clients:
        c.close()


@pytest.fixture
def login_again():
    """Abre una segunda sesión (otro dispositivo) para el mismo usuario."""
    def _login_again(user: TestUser) -> TestClient:
        client = TestClient(app)
        token = _login(client, user.email)
        client.headers["Authorization"] = f"Bearer {token}"
        return client
    return _login_again


@pytest.fixture
def alice(make_user):
    return make_user("alice")


@pytest.fixture
def bob(make_user):
    return make_user("bob")


@pytest.fixture
def make_chat():
    """Crea personaje + persona + chat propiedad de `user` y devuelve el id del chat."""
    def _make(user: TestUser) -> uuid.UUID:
        character = Character(user_id=user.id, name=f"Personaje de {user.email}")
        persona = Persona(user_id=user.id, name="Viajero")
        chat = Chat(user_id=user.id, character_id=character.id, persona_id=persona.id, model="test-model")
        _save(character, persona, chat)
        return chat.id
    return _make


@pytest.fixture
def make_lorebook():
    def _make(owner: TestUser, visibility: VisibilityEnum, entry_text: str | None = None, keyword: str | None = None) -> uuid.UUID:
        lorebook = Lorebook(user_id=owner.id, name=f"lorebook-{visibility.value}", visibility=visibility)
        _save(lorebook)
        if entry_text:
            _save(LorebookEntry(lorebook_id=lorebook.id, content=entry_text, keywords=keyword, chroma_id=str(uuid.uuid4())))
        return lorebook.id
    return _make


@pytest.fixture
def make_character():
    def _make(owner: TestUser) -> uuid.UUID:
        character = Character(user_id=owner.id, name="Personaje")
        _save(character)
        return character.id
    return _make


@pytest.fixture
def make_scenario():
    def _make(owner: TestUser) -> uuid.UUID:
        scenario = Scenario(user_id=owner.id, name="Escenario", opening_scenario="Comienza la aventura.")
        _save(scenario)
        return scenario.id
    return _make


@dataclass
class FakeLLM:
    """Sustituye al LLM. Configurable por test y registra lo que recibió."""
    chunks: list[str] = field(default_factory=lambda: ["Hola ", "mundo"])
    tokens: int = 42
    fail_after_first_chunk: bool = False
    system_prompts: list[str] = field(default_factory=list)
    db_connections_during_stream: list[int] = field(default_factory=list)

    def stream(self, model, system_prompt, history, temperature):
        self.system_prompts.append(system_prompt)
        self.db_connections_during_stream.append(engine.pool.checkedout())
        for i, chunk in enumerate(self.chunks):
            yield (chunk, None)
            if self.fail_after_first_chunk and i == 0:
                raise Exception("API Error: 503 overloaded")
        yield ("", TokenUsage(self.tokens - 2, 2, self.tokens))


@pytest.fixture(autouse=True)
def fake_llm(monkeypatch):
    llm = FakeLLM()
    monkeypatch.setattr(message_service, "generate_character_response_stream", llm.stream)
    # El resumen se lanza en un hilo aparte; en los tests no queremos llamadas reales.
    monkeypatch.setattr(message_service, "_summarize_chat_if_needed", lambda chat_id: None)
    return llm
