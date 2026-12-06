import uuid
from sqlmodel import Session, select
from datetime import datetime, timezone
from app.models.user_settings import UserSettings
from app.schemas.user_schema import UserSettingsUpdate, UserUpdate
from app.models.user import User
from app.repositories import user_repository

def update_user_profile(session: Session, user: User, user_update: UserUpdate) -> User:
    if user_update.email is not None:
        user.email = user_update.email
    if user_update.username is not None:
        user.username = user_update.username
    return user_repository.update_user(session, user)

def update_user_avatar(session: Session, user: User, avatar_url: str) -> User:
    user.avatar_url = avatar_url
    return user_repository.update_user(session, user)
def get_user_settings(session: Session, user_id: uuid.UUID) -> UserSettings:
    statement = select(UserSettings).where(UserSettings.user_id == user_id)
    settings = session.exec(statement).first()
    # Si no tiene settings creados, generamos los defaults automáticamente
    if not settings:
        settings = UserSettings(user_id=user_id)
        session.add(settings)
        session.commit()
        session.refresh(settings)
    return settings

def is_explicit_content_allowed(session: Session, user_id: uuid.UUID) -> bool:
    """¿Activó el usuario «contenido explícito»? Sin ajustes guardados, no (no crea la fila)."""
    return bool(session.exec(select(UserSettings.nsfw_enabled).where(UserSettings.user_id == user_id)).first())

def update_user_settings(session: Session, user_id: uuid.UUID, settings_in: UserSettingsUpdate) -> UserSettings:
    settings = get_user_settings(session, user_id)
    update_data = settings_in.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(settings, key, value)
        
    settings.updated_at = datetime.now(timezone.utc)
    session.add(settings)
    session.commit()
    session.refresh(settings)
    return settings
