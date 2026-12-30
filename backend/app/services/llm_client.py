import logging
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
import httpx
from openai import APITimeoutError, OpenAI
from pathlib import Path
from app.config import OPENROUTER_API_KEY, LLM_DEBUG_LOG
from app.core.exceptions import LLMTimeoutException, LLMProviderException
from app.core.llm_models import AVAILABLE_MODELS, DEFAULT_CHAT_MODEL, FALLBACK_MODEL

from app.core.llm_budget import CHAT_OUTPUT_TOKENS, SUMMARY_OUTPUT_TOKENS

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class TokenUsage:
    input_tokens: int
    output_tokens: int
    total_tokens: int
    model: str | None = None
    generation_id: str | None = None
    cost_usd: Decimal | None = None

    @classmethod
    def from_provider(cls, usage, *, model=None, generation_id=None) -> "TokenUsage":
        if usage is None:
            return cls(0, 0, 0, model, generation_id)
        raw_cost = getattr(usage, "cost", None)
        try:
            cost = Decimal(str(raw_cost)) if raw_cost is not None else None
            if cost is not None and (not cost.is_finite() or cost < 0):
                cost = None
        except InvalidOperation:
            cost = None
        return cls(usage.prompt_tokens, usage.completion_tokens, usage.total_tokens, model, generation_id, cost)


@dataclass(frozen=True)
class Completion:
    content: str | None
    finish_reason: str
    usage: TokenUsage | None = None

# Los errores se convierten en LLMTimeoutException / LLMProviderException, que llevan
# mensajes genéricos para el usuario. El detalle del proveedor queda en la causa
# (`from e`) y se ve en el log, nunca en la respuesta al navegador.
_TIMEOUT_ERRORS = (httpx.TimeoutException, APITimeoutError)

# backend/debug_llm_raw_output.txt (ignorado por .gitignore). Solo se escribe con LLM_DEBUG_LOG=true.
DEBUG_LOG_PATH = Path(__file__).resolve().parent.parent.parent / "debug_llm_raw_output.txt"

client = OpenAI(
    base_url="https://openrouter.ai/api/v1",
    api_key=OPENROUTER_API_KEY,
    timeout=30.0,
)


def _sanitize_model(model: str) -> str:
    """Return the model if supported, otherwise fall back to DEFAULT_CHAT_MODEL."""
    if model not in AVAILABLE_MODELS:
        logger.warning(f"Model '{model}' not in AVAILABLE_MODELS. Falling back to {DEFAULT_CHAT_MODEL}.")
        return DEFAULT_CHAT_MODEL
    return model


def _build_kwargs(model: str) -> dict:
    kwargs = {}
    if "deepseek" in model.lower():
        kwargs["extra_body"] = {"repetition_penalty": 1.12}
    return kwargs


def _is_retryable_error(e: Exception) -> bool:
    """Return True if the error warrants a retry with the fallback model."""
    msg = str(e).lower()
    return any(code in msg for code in ["502", "503", "429", "rate limit", "overloaded"])


def generate_character_response(
    model: str, system_prompt: str, messages: list[dict], temperature: float,
    *, max_output_tokens: int = SUMMARY_OUTPUT_TOKENS,
) -> Completion:
    model = _sanitize_model(model)

    def _call(m: str) -> Completion:
        kwargs = _build_kwargs(m)
        response = client.chat.completions.create(
            model=m,
            temperature=temperature,
            max_tokens=max_output_tokens,
            messages=[
                {"role": "system", "content": system_prompt},
                *messages,
            ],
            **kwargs,
        )
        choice = response.choices[0]
        usage = TokenUsage.from_provider(
            response.usage, model=getattr(response, "model", None), generation_id=getattr(response, "id", None),
        )
        return Completion(choice.message.content, choice.finish_reason, usage)

    try:
        return _call(model)
    except _TIMEOUT_ERRORS as e:
        raise LLMTimeoutException() from e
    except Exception as e:
        if _is_retryable_error(e) and model != FALLBACK_MODEL:
            logger.warning(f"Model {model} failed ({e}). Retrying with fallback {FALLBACK_MODEL}.")
            try:
                return _call(FALLBACK_MODEL)
            except Exception as e2:
                raise LLMProviderException() from e2
        raise LLMProviderException() from e


def generate_character_response_stream(
    model: str, system_prompt: str, messages: list[dict], temperature: float
):
    model = _sanitize_model(model)
    prompt_chars = len(system_prompt) + sum(len(m.get("content", "")) for m in messages)
    logger.info(f"[LLM] model={model} prompt_chars={prompt_chars} n_messages={len(messages)}")

    def _make_stream(m: str):
        kwargs = _build_kwargs(m)
        return client.chat.completions.create(
            model=m,
            temperature=temperature,
            max_tokens=CHAT_OUTPUT_TOKENS,
            messages=[
                {"role": "system", "content": system_prompt},
                *messages,
            ],
            stream=True,
            stream_options={"include_usage": True},
            **kwargs,
        )

    try:
        response = _make_stream(model)
    except _TIMEOUT_ERRORS as e:
        raise LLMTimeoutException() from e
    except Exception as e:
        if _is_retryable_error(e) and model != FALLBACK_MODEL:
            logger.warning(f"Stream model {model} failed ({e}). Retrying with fallback {FALLBACK_MODEL}.")
            try:
                response = _make_stream(FALLBACK_MODEL)
            except Exception as e2:
                raise LLMProviderException() from e2
        else:
            raise LLMProviderException() from e

    import time
    start = time.monotonic()
    first_chunk_logged = False
    full_debug_text = []
    effective_model = None
    generation_id = None
    reported_generation = False
    try:
        for chunk in response:
            effective_model = getattr(chunk, "model", None) or effective_model
            generation_id = getattr(chunk, "id", None) or generation_id
            if getattr(chunk, "usage", None) is not None:
                logger.info(f"[LLM] total stream time: {time.monotonic() - start:.2f}s, tokens={chunk.usage.total_tokens}")
                reported_generation = True
                yield ("", TokenUsage.from_provider(chunk.usage, model=effective_model, generation_id=generation_id))
            elif not reported_generation and generation_id:
                reported_generation = True
                yield ("", TokenUsage.from_provider(None, model=effective_model, generation_id=generation_id))
            if len(chunk.choices) > 0 and chunk.choices[0].delta.content:
                piece = chunk.choices[0].delta.content
                full_debug_text.append(piece)
                if not first_chunk_logged:
                    logger.info(f"[LLM] time to first chunk: {time.monotonic() - start:.2f}s")
                    first_chunk_logged = True
                yield (piece, None)
    except _TIMEOUT_ERRORS as e:
        raise LLMTimeoutException() from e
    except Exception as e:
        raise LLMProviderException() from e
    finally:
        response.close()
        if LLM_DEBUG_LOG:
            raw = "".join(full_debug_text)
            try:
                with open(DEBUG_LOG_PATH, "a", encoding="utf-8") as f:
                    f.write(f"\n\n{'='*80}\n[{time.strftime('%Y-%m-%d %H:%M:%S')}] chars={len(raw)}\n{'='*80}\n{raw}\n")
            except OSError:
                logger.exception("Could not write LLM debug log")
