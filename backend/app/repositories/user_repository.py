from sqlmodel import Session, select
from app.models.user import User
import uuid

def create_user(session: Session, user: User) -> User:
    session.add(user)
    session.commit()
    session.refresh(user)
    return user

def get_user_by_id(session: Session, user_id: uuid.UUID) -> User | None:
    return session.get(User, user_id)

def get_user_by_email(session: Session, email: str) -> User | None:
    statement = select(User).where(User.email == email)
    return session.exec(statement).first()

def get_user_by_username(session: Session, username: str) -> User | None:
    statement = select(User).where(User.username == username)
    return session.exec(statement).first()

def add_tokens_used(session: Session, user_id: uuid.UUID, tokens: int) -> None:
    user = session.get(User, user_id)
    if user:
        user.total_tokens_used += tokens
        session.add(user)
        session.commit()

def update_user(session: Session, user: User) -> User:
    session.add(user)
    session.commit()
    session.refresh(user)
    return user
