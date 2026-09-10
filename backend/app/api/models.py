from fastapi import APIRouter, Depends
from app.core.security import get_current_user
from app.models.user import User
from app.core.llm_models import AVAILABLE_MODELS, LLMModelConfig
from typing import List

router = APIRouter(tags=["Models"])


@router.get("/", response_model=List[LLMModelConfig])
def list_models(current_user: User = Depends(get_current_user)):
    """Returns the list of supported LLM models with metadata for the model selector."""
    return list(AVAILABLE_MODELS.values())
