"""Paginación por limit/offset para los listados.

Todos los listados devuelven como mucho MAX_PAGE_SIZE elementos por petición. El
frontend pide la página siguiente con `offset` mientras la última llegue llena.
"""
from dataclasses import dataclass

from fastapi import Query

DEFAULT_PAGE_SIZE = 50
MAX_PAGE_SIZE = 100


@dataclass(frozen=True)
class Page:
    limit: int
    offset: int


def page_params(
    limit: int = Query(DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE, description="Elementos por página"),
    offset: int = Query(0, ge=0, description="Elementos a saltar"),
) -> Page:
    return Page(limit=limit, offset=offset)


def paginate(statement, page: Page):
    """Aplica la página a una consulta. La consulta debe tener un orden estable
    (terminar en una columna única, como el id), o las páginas podrían solaparse."""
    return statement.limit(page.limit).offset(page.offset)


def like_pattern(text: str) -> str:
    """Patrón para buscar `text` como subcadena con LIKE/ILIKE, tratando % y _ como
    caracteres normales. Usar con `escape="\\\\"` (la barra invertida es el escape)."""
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"
