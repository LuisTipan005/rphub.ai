"""Fechas: siempre UTC y con zona horaria, en SQLite y en PostgreSQL.

Antes las columnas eran `timestamp` sin zona: PostgreSQL convertía las fechas con zona a la
hora local del servidor (UTC-5 en Ecuador) y las leía como UTC, con 5 horas de error. El CI
usa una zona distinta de UTC a propósito para que esto se note.
"""
from datetime import datetime, timedelta, timezone

from sqlmodel import Session

from app.db.postgres import engine
from app.models.chat import Chat
from app.models.types import utc_now
from tests.conftest import _save

INSTANT = datetime(2026, 6, 1, 15, 0, tzinfo=timezone.utc)
ECUADOR = timezone(timedelta(hours=-5))


def _completed_at(chat_id) -> datetime:
    with Session(engine) as s:
        return s.get(Chat, chat_id).mission_completed_at


def _chat(make_chat, user, **fields):
    chat_id = make_chat(user)
    with Session(engine) as s:
        chat = s.get(Chat, chat_id)
        for name, value in fields.items():
            setattr(chat, name, value)
        s.add(chat)
        s.commit()
    return chat_id


def test_un_instante_se_lee_igual_que_se_guardó(alice, make_chat):
    chat_id = _chat(make_chat, alice, mission_completed_at=INSTANT)
    stored = _completed_at(chat_id)
    assert stored == INSTANT
    assert stored.utcoffset() == timedelta(0)


def test_una_fecha_con_otra_zona_es_el_mismo_instante(alice, make_chat):
    # 10:00 en Ecuador son las 15:00 UTC
    chat_id = _chat(make_chat, alice, mission_completed_at=datetime(2026, 6, 1, 10, 0, tzinfo=ECUADOR))
    assert _completed_at(chat_id) == INSTANT


def test_una_fecha_sin_zona_se_entiende_como_utc(alice, make_chat):
    chat_id = _chat(make_chat, alice, mission_completed_at=INSTANT.replace(tzinfo=None))
    assert _completed_at(chat_id) == INSTANT


def test_las_fechas_por_defecto_son_de_ahora_y_con_zona(alice, make_chat):
    before = utc_now()
    chat_id = make_chat(alice)
    with Session(engine) as s:
        created_at = s.get(Chat, chat_id).created_at
    assert created_at.tzinfo is not None
    assert before - timedelta(seconds=1) <= created_at <= utc_now() + timedelta(seconds=1)


def test_la_api_devuelve_la_fecha_con_zona(alice, make_chat):
    chat_id = _chat(make_chat, alice, mission_completed_at=INSTANT)
    body = alice.client.get(f"/api/chats/{chat_id}").json()
    # El navegador interpreta «…Z» como UTC; sin zona la leería como hora local
    assert body["mission_completed_at"].endswith(("Z", "+00:00"))
    assert datetime.fromisoformat(body["mission_completed_at"].replace("Z", "+00:00")) == INSTANT

