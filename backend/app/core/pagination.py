"""Paginación por limit/offset para los listados.

Los listados devuelven como mucho MAX_PAGE_SIZE elementos por petición.
Los que usan linked_page anuncian la navegación mediante el encabezado Link.
"""
from dataclasses import dataclass
from typing import TypeVar
from urllib.parse import urlencode

from fastapi import Query, Request, Response

DEFAULT_PAGE_SIZE = 50
MAX_PAGE_SIZE = 100


@dataclass(frozen=True)
class Page:
    limit: int
    offset: int

    def with_lookahead(self) -> "Page":
        return Page(limit=self.limit + 1, offset=self.offset)


def page_params(
    limit: int = Query(DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE, description="Elementos por página"),
    offset: int = Query(0, ge=0, description="Elementos a saltar"),
) -> Page:
    return Page(limit=limit, offset=offset)


def paginate(statement, page: Page):
    """Aplica la página a una consulta. La consulta debe tener un orden estable
    (terminar en una columna única, como el id), o las páginas podrían solaparse."""
    return statement.limit(page.limit).offset(page.offset)


LINK_PAGINATION_RESPONSE = {200: {"headers": {"Link": {
        "description": "RFC 8288 pagination links (prev and next when available).",
        "schema": {"type": "string"},
    }}}}


T = TypeVar("T")


def linked_page(request: Request, response: Response, page: Page, items: list[T]) -> list[T]:
    """Build pagination links and discard the lookahead row."""
    filters = [(key, value) for key, value in request.query_params.multi_items() if key not in {"limit", "offset"}]

    def link(offset: int, relation: str) -> str:
        query = urlencode([*filters, ("limit", page.limit), ("offset", offset)])
        return f'<?{query}>; rel="{relation}"'

    links = []
    if page.offset > 0:
        links.append(link(max(0, page.offset - page.limit), "prev"))
    if len(items) > page.limit:
        links.append(link(page.offset + page.limit, "next"))
    if links:
        response.headers["Link"] = ", ".join(links)
    return items[:page.limit]


def like_pattern(text: str) -> str:
    """Patrón para buscar `text` como subcadena con LIKE/ILIKE, tratando % y _ como
    caracteres normales. Usar con `escape="\\\\"` (la barra invertida es el escape)."""
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"
