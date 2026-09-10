from fastapi import APIRouter, Depends
from sqlmodel import Session
from app.db.postgres import get_session
from app.schemas.tag_schema import TagRead
from app.repositories import tag_repository

router = APIRouter(tags=["Tags"])

@router.get("/", response_model=list[TagRead])
def get_tags(session: Session = Depends(get_session)):
    return tag_repository.get_all_tags(session)
