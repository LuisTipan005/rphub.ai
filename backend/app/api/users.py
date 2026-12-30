from fastapi import APIRouter, Depends, UploadFile, File
from app.core.security import get_current_user
from app.models.user import User
from app.schemas.user_schema import UserRead, UserSettingsRead, UserSettingsUpdate, UserUsageRead, UserUpdate
from app.core.file_utils import replace_owned_upload, save_upload_file
from app.services import user_service
from app.repositories import user_repository
from sqlmodel import Session
from app.db.postgres import get_session

router = APIRouter(tags=["Users"])

@router.get("/me", response_model=UserRead)
def get_current_user_profile(current_user: User = Depends(get_current_user)):
    return current_user

@router.get("/me/settings", response_model=UserSettingsRead)
def get_settings(session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return user_service.get_user_settings(session, current_user.id)

@router.patch("/me/settings", response_model=UserSettingsRead)
def update_settings(settings_in: UserSettingsUpdate, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return user_service.update_user_settings(session, current_user.id, settings_in)

@router.get("/me/usage", response_model=UserUsageRead)
def get_my_usage(current_user: User = Depends(get_current_user), session: Session = Depends(get_session)):
    return UserUsageRead(
        total_tokens_used=current_user.total_tokens_used,
        by_kind=user_repository.list_llm_usage(session, current_user.id),
        billing=user_repository.get_billing_breakdown(session, current_user.id),
    )

@router.patch("/me", response_model=UserRead)
def update_me(user_update: UserUpdate, current_user: User = Depends(get_current_user), session: Session = Depends(get_session)):
    return user_service.update_user_profile(session, current_user, user_update)

@router.post("/me/avatar", response_model=UserRead)
async def upload_avatar(file: UploadFile = File(...), current_user: User = Depends(get_current_user), session: Session = Depends(get_session)):
    old_avatar = current_user.avatar_url
    avatar_url = await save_upload_file(file, "users", current_user.id)
    updated = user_service.update_user_avatar(session, current_user, avatar_url)
    replace_owned_upload(old_avatar, updated.avatar_url, "users", current_user.id)
    return updated

