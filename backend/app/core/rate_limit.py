"""
Límites de peticiones (rate limiting) con ventana deslizante en memoria.

- Login y registro: por IP, contra fuerza bruta y creación masiva de cuentas.
- Endpoints que llaman al LLM (mensajes, swipe, posts, comentarios): por usuario,
  porque cada llamada cuesta saldo de OpenRouter. Comparten un mismo presupuesto.

Limitación: el estado vive en la memoria del proceso. Con varios workers de
uvicorn cada uno lleva su propia cuenta; para escalar habría que moverlo a Redis.
Detrás de un proxy, arranca uvicorn con --proxy-headers para ver la IP real.
"""
import math
import threading
import time
from collections import deque

from fastapi import Depends, Request

from app.config import (
    LLM_RATE_LIMIT_PER_DAY,
    LLM_RATE_LIMIT_PER_MINUTE,
    LOGIN_RATE_LIMIT_PER_MINUTE,
    RATE_LIMIT_ENABLED,
    REGISTER_RATE_LIMIT_PER_HOUR,
)
from app.core.exceptions import RateLimitException
from app.core.security import get_current_user
from app.models.user import User

_lock = threading.Lock()


class SlidingWindowLimiter:
    def __init__(self, limit: int, window_seconds: int):
        self.limit = limit
        self.window = window_seconds
        self._hits: dict[str, deque[float]] = {}
        self._calls_since_cleanup = 0

    def _prune(self, key: str, now: float) -> deque[float]:
        hits = self._hits.setdefault(key, deque())
        while hits and hits[0] <= now - self.window:
            hits.popleft()
        return hits

    def retry_after(self, key: str, now: float) -> int | None:
        """Segundos hasta que se libere un hueco, o None si hay hueco ya."""
        hits = self._prune(key, now)
        if len(hits) < self.limit:
            return None
        return max(1, math.ceil(hits[0] + self.window - now))

    def record(self, key: str, now: float) -> None:
        self._hits.setdefault(key, deque()).append(now)
        self._calls_since_cleanup += 1
        if self._calls_since_cleanup >= 1000:  # evita que crezca sin límite con IPs/usuarios viejos
            self._calls_since_cleanup = 0
            for k in [k for k, h in self._hits.items() if not h or h[-1] <= now - self.window]:
                del self._hits[k]

    def reset(self) -> None:
        self._hits.clear()


login_per_ip = SlidingWindowLimiter(LOGIN_RATE_LIMIT_PER_MINUTE, 60)
register_per_ip = SlidingWindowLimiter(REGISTER_RATE_LIMIT_PER_HOUR, 3600)
llm_per_user_minute = SlidingWindowLimiter(LLM_RATE_LIMIT_PER_MINUTE, 60)
llm_per_user_day = SlidingWindowLimiter(LLM_RATE_LIMIT_PER_DAY, 86400)

reports_per_user = SlidingWindowLimiter(10, 3600)
parental_per_user = SlidingWindowLimiter(10, 60)
ALL_LIMITERS = (login_per_ip, register_per_ip, llm_per_user_minute, llm_per_user_day, reports_per_user, parental_per_user)


def _enforce(checks: list[tuple[SlidingWindowLimiter, str]], message: str) -> None:
    """Comprueba todos los límites y, solo si todos tienen hueco, registra la petición en todos."""
    if not RATE_LIMIT_ENABLED:
        return
    now = time.monotonic()
    with _lock:
        waits = [w for limiter, key in checks if (w := limiter.retry_after(key, now)) is not None]
        if waits:
            raise RateLimitException(message, retry_after=max(waits))
        for limiter, key in checks:
            limiter.record(key, now)


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def limit_login(request: Request) -> None:
    _enforce([(login_per_ip, _client_ip(request))],
             "Demasiados intentos de inicio de sesión. Espera un minuto e inténtalo de nuevo.")


def limit_register(request: Request) -> None:
    _enforce([(register_per_ip, _client_ip(request))],
             "Se han creado demasiadas cuentas desde esta red. Inténtalo más tarde.")


def limit_llm(current_user: User = Depends(get_current_user)) -> None:
    key = str(current_user.id)
    _enforce([(llm_per_user_minute, key), (llm_per_user_day, key)],
             "Estás enviando mensajes demasiado rápido. Espera un momento e inténtalo de nuevo.")


def limit_problem_report(current_user: User = Depends(get_current_user)) -> None:
    _enforce([(reports_per_user, str(current_user.id))], "Enviaste demasiados reportes. Inténtalo más tarde.")


def limit_parental(current_user: User = Depends(get_current_user)) -> None:
    _enforce([(parental_per_user, str(current_user.id))], "Demasiados intentos de control parental. Inténtalo más tarde.")
