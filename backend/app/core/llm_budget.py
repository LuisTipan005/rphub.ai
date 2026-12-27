"""Conservative input accounting across the models and the fallback.

Each UTF-8 byte consumes one unit of the budget, with space reserved for role
markers and the chat template. Provider usage is recorded separately.
"""
from app.core.llm_models import AVAILABLE_MODELS, DEFAULT_CHAT_MODEL, FALLBACK_MODEL


CHAT_OUTPUT_TOKENS = 700
SUMMARY_OUTPUT_TOKENS = 600
MESSAGE_OVERHEAD = 16
PROMPT_OVERHEAD = 32


def text_cost(text: str) -> int:
    return len(text.encode("utf-8"))


def message_cost(content: str) -> int:
    return MESSAGE_OVERHEAD + text_cost(content)


def prompt_cost(system_prompt: str, messages: list[dict]) -> int:
    return PROMPT_OVERHEAD + message_cost(system_prompt) + sum(message_cost(m["content"]) for m in messages)


def input_budget(configured: int, model: str, output_tokens: int) -> int:
    model_limit = AVAILABLE_MODELS.get(model, AVAILABLE_MODELS[DEFAULT_CHAT_MODEL]).context_limit
    fallback_limit = AVAILABLE_MODELS[FALLBACK_MODEL].context_limit
    return min(configured, min(model_limit, fallback_limit) - output_tokens)


def text_prefix(text: str, budget: int) -> str:
    return text.encode("utf-8")[:max(0, budget)].decode("utf-8", errors="ignore")
