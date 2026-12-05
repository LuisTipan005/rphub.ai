"""Tipo de columna para fechas: siempre UTC y con zona horaria.

Las columnas `timestamp` sin zona guardaban lo que PostgreSQL entendiera según la zona del
servidor: una fecha con zona se convertía a la hora local (UTC-5 en Ecuador) y otra sin zona
se guardaba tal cual, así que en la misma base convivían dos horas distintas. Con este tipo
la columna es `timestamptz`, lo que se guarda es un instante concreto y lo que se lee sale
siempre en UTC con zona, también en SQLite (que no guarda la zona)."""
from datetime import datetime, timezone

from sqlalchemy import DateTime
from sqlalchemy.types import TypeDecorator


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class UTCDateTime(TypeDecorator):
    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect) -> datetime | None:
        if value is None:
            return None
        # Una fecha sin zona es UTC por convención, nunca la hora local de quien la escribe
        return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)

    def process_result_value(self, value: datetime | None, dialect) -> datetime | None:
        if value is None:
            return None
        return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)
