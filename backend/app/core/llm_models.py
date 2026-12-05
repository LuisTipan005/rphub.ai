from enum import Enum
from pydantic import BaseModel
from typing import Dict


class ModelTier(str, Enum):
    FREE = "free"
    STANDARD = "standard"
    PREMIUM = "premium"


class LLMModelConfig(BaseModel):
    id: str
    name: str
    provider: str
    tier: ModelTier
    context_limit: int
    recommended_temperature: float = 0.8
    description: str


AVAILABLE_MODELS: Dict[str, LLMModelConfig] = {
    "deepseek/deepseek-chat": LLMModelConfig(
        id="deepseek/deepseek-chat",
        name="DeepSeek V3",
        provider="DeepSeek",
        tier=ModelTier.FREE,
        context_limit=64000,
        recommended_temperature=0.7,
        description="Rápido, coherente y eficiente para roleplay estándar."
    ),
    "meta-llama/llama-3.3-70b-instruct": LLMModelConfig(
        id="meta-llama/llama-3.3-70b-instruct",
        name="Llama 3.3 70B",
        provider="Meta",
        tier=ModelTier.STANDARD,
        context_limit=32768,
        recommended_temperature=0.85,
        description="Creatividad excepcional, formato dinámico y prosa profunda."
    ),
    "google/gemini-3.5-flash": LLMModelConfig(
        id="google/gemini-3.5-flash",
        name="Gemini 3.5 Flash",
        provider="Google",
        tier=ModelTier.STANDARD,
        context_limit=128000,
        recommended_temperature=0.8,
        description="Gran ventana de contexto a costo estándar. Ideal para chats muy largos."
    ),
    "anthropic/claude-3.5-sonnet": LLMModelConfig(
        id="anthropic/claude-3.5-sonnet",
        name="Claude 3.5 Sonnet",
        provider="Anthropic",
        tier=ModelTier.PREMIUM,
        context_limit=200000,
        recommended_temperature=0.8,
        description="Narrativa premium, matiz profundo y expresiones de personaje ricas."
    ),
}

FALLBACK_TEMPERATURE = 0.8


def default_temperature(model_id: str) -> float:
    """Temperatura con la que empieza un chat: la recomendada para ese modelo. Con 1,0 el
    personaje se desvía de su carácter y repite más; el usuario puede subirla en el chat."""
    config = AVAILABLE_MODELS.get(model_id)
    return config.recommended_temperature if config else FALLBACK_TEMPERATURE


# Modelo con el que empiezan los chats, misiones, posts y comentarios (única fuente: el frontend no manda modelo
# al crear un chat). También sustituye a un modelo que no esté en AVAILABLE_MODELS.
DEFAULT_CHAT_MODEL = "deepseek/deepseek-chat"
DEFAULT_SUMMARIZER_MODEL = "google/gemini-3.5-flash"
# Si el modelo falla con un error reintentable (502, 503, 429...), se repite la llamada con este.
FALLBACK_MODEL = "meta-llama/llama-3.3-70b-instruct"
