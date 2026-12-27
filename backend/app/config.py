import os
import uuid
from dotenv import load_dotenv

load_dotenv()
DATABASE_URL= os.getenv("DATABASE_URL")
JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY")
OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY")
SUPPORT_ADMIN_USER_IDS = frozenset(uuid.UUID(value.strip()) for value in os.getenv("SUPPORT_ADMIN_USER_IDS", "").split(",") if value.strip())

CORS_ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv("CORS_ALLOWED_ORIGINS", "").split(",")
    if origin.strip()
]
if "*" in CORS_ALLOWED_ORIGINS:
    raise ValueError("CORS_ALLOWED_ORIGINS requiere orígenes explícitos al usar credenciales")

def _env_bool(name: str, default: bool) -> bool:
    value = os.getenv(name, str(default)).strip().lower()
    if value not in {"true", "false"}:
        raise ValueError(f"{name} debe ser true o false")
    return value == "true"

REFRESH_COOKIE_SECURE = _env_bool("REFRESH_COOKIE_SECURE", True)
# Solo para depurar en local: imprime todo el SQL / guarda cada respuesta del LLM en disco.
SQL_ECHO = _env_bool("SQL_ECHO", False)
LLM_DEBUG_LOG = _env_bool("LLM_DEBUG_LOG", False)

def _env_int(name: str, default: int) -> int:
    value = os.getenv(name, str(default)).strip()
    if not value.isdigit() or int(value) < 1:
        raise ValueError(f"{name} debe ser un entero positivo")
    return int(value)

# Presupuestos conservadores de entrada (incluyen el formato de los mensajes).
CHAT_INPUT_TOKEN_BUDGET = _env_int("CHAT_INPUT_TOKEN_BUDGET", 24000)
SUMMARY_INPUT_TOKEN_BUDGET = _env_int("SUMMARY_INPUT_TOKEN_BUDGET", 32000)
if min(CHAT_INPUT_TOKEN_BUDGET, SUMMARY_INPUT_TOKEN_BUDGET) < 4096:
    raise ValueError("Los presupuestos de entrada requieren al menos 4096 unidades")


# Límites de peticiones (ver app/core/rate_limit.py)
CHAT_MAX_ACTIVE_GENERATIONS = _env_int("CHAT_MAX_ACTIVE_GENERATIONS", 8)
RATE_LIMIT_ENABLED = _env_bool("RATE_LIMIT_ENABLED", True)
LOGIN_RATE_LIMIT_PER_MINUTE = _env_int("LOGIN_RATE_LIMIT_PER_MINUTE", 5)        # por IP
REGISTER_RATE_LIMIT_PER_HOUR = _env_int("REGISTER_RATE_LIMIT_PER_HOUR", 5)      # por IP
LLM_RATE_LIMIT_PER_MINUTE = _env_int("LLM_RATE_LIMIT_PER_MINUTE", 20)           # por usuario
LLM_RATE_LIMIT_PER_DAY = _env_int("LLM_RATE_LIMIT_PER_DAY", 500)                # por usuario

if not DATABASE_URL:
    raise ValueError("DATABASE_URL no está definido")
if not JWT_SECRET_KEY:
    raise ValueError("JWT_SECRET_KEY no está definido")
if not OPENROUTER_API_KEY:
    raise ValueError("OPENROUTER_API_KEY no está definido")