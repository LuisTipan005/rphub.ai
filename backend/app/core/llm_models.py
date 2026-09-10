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

DEFAULT_CHAT_MODEL = "meta-llama/llama-3.3-70b-instruct"
DEFAULT_SUMMARIZER_MODEL = "google/gemini-3.5-flash"
FALLBACK_MODEL = "meta-llama/llama-3.3-70b-instruct"
