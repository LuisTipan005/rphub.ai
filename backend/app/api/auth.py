from datetime import datetime, timedelta, timezone
import uuid

from fastapi import APIRouter, Depends, Response, Cookie
from sqlmodel import Session
from pydantic import BaseModel

from app.config import REFRESH_COOKIE_SECURE
from app.db.postgres import get_session
from app.schemas.user_schema import UserCreate, UserRead
from app.services import auth_service
from app.repositories import user_repository
from app.core.exceptions import AppException, InvalidRefreshTokenException
from app.core.rate_limit import limit_login, limit_register

router = APIRouter(tags=["Auth"])

class LoginRequest(BaseModel):
    email: str
    password: str


def _set_refresh_cookie(response: Response, refresh_token: str, expires_at: datetime) -> None:
    # HttpOnly: el JavaScript de la página no puede leerla (protege frente a XSS).
    # Caduca a la vez que la sesión, aunque el token cambie en cada refresh.
    max_age = max(0, int((expires_at - datetime.now(timezone.utc)).total_seconds()))
    response.set_cookie(
        key="refresh_token",
        value=refresh_token,
        httponly=True,
        max_age=max_age,
        samesite="lax",
        secure=REFRESH_COOKIE_SECURE,
    )

@router.post("/register", response_model=UserRead, dependencies=[Depends(limit_register)])
def register(user_in: UserCreate, session: Session = Depends(get_session)):
    # Validamos duplicados primero
    if user_repository.get_user_by_email(session, user_in.email):
        raise AppException(400, "EMAIL_EXISTS", "El correo electrónico ya está registrado.")
    if user_repository.get_user_by_username(session, user_in.username):
        raise AppException(400, "USERNAME_EXISTS", "El nombre de usuario ya está registrado.")
        
    user = auth_service.register_user(session, user_create=user_in)
    return user

@router.post("/login", dependencies=[Depends(limit_login)])
def login(login_req: LoginRequest, response: Response, session: Session = Depends(get_session)):
    # Pasamos un device_info estático por ahora
    access_token, refresh_token = auth_service.login(
        session=session, 
        email=login_req.email, 
        password=login_req.password, 
        device_info="web_browser"
    )
    expires_at = datetime.now(timezone.utc) + timedelta(days=auth_service.REFRESH_TOKEN_EXPIRE_DAYS)
    _set_refresh_cookie(response, refresh_token, expires_at)
    return {"access_token": access_token, "token_type": "bearer"}

@router.post("/refresh", responses={204: {"description": "No active session in optional mode"}})
def refresh(
    response: Response,
    refresh_token: str | None = Cookie(default=None),
    session: Session = Depends(get_session),
    optional: bool = False,
    expected_user_id: uuid.UUID | None = None,
):
    try:
        if not refresh_token:
            raise InvalidRefreshTokenException()
        result = auth_service.refresh_access_token(session, refresh_token, expected_user_id)
    except InvalidRefreshTokenException:
        if optional:
            return Response(status_code=204)
        raise
    if result.refresh_token:
        _set_refresh_cookie(response, result.refresh_token, result.expires_at)
    return {"access_token": result.access_token, "token_type": "bearer"}

@router.post("/logout")
def logout(
    response: Response,
    refresh_token: str | None = Cookie(default=None),
    session: Session = Depends(get_session),
    expected_user_id: uuid.UUID | None = None,
):
    if refresh_token and not auth_service.logout(session, refresh_token, expected_user_id):
        return {"message": "La cuenta de esta pestaña se cerró."}
    response.delete_cookie(
        "refresh_token",
        httponly=True,
        samesite="lax",
        secure=REFRESH_COOKIE_SECURE,
    )
    return {"message": "Sesión cerrada exitosamente"}

from app.core.security import get_current_user, get_current_session_id
from app.models.user import User
from app.schemas.user_schema import SessionRead

class PasswordChange(BaseModel):
    current_password: str
    new_password: str

@router.patch("/change-password")
def change_password_endpoint(
    data: PasswordChange,
    current_user: User = Depends(get_current_user),
    current_session_id: uuid.UUID = Depends(get_current_session_id),
    session: Session = Depends(get_session),
):
    auth_service.change_password(session, current_user, data.current_password, data.new_password, current_session_id)
    return {"message": "Password actualizado correctamente."}

@router.get("/sessions", response_model=list[SessionRead])
def get_sessions(session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return auth_service.get_active_sessions(session, current_user.id)

@router.delete("/sessions")
def delete_all_sessions(session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    auth_service.revoke_all_sessions(session, current_user.id)
    return {"message": "Todas las sesiones han sido revocadas"}

@router.delete("/sessions/{session_id}")
def delete_session(session_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    auth_service.revoke_session_by_id(session, current_user.id, session_id)
    return {"message": "Sesión revocada exitosamente"}
