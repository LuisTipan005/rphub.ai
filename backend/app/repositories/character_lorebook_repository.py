from typing import List
import uuid
from sqlalchemy.orm import selectinload
from sqlmodel import Session, select
from app.models.character import Character
from app.models.character_lorebook import CharacterLorebook
from app.models.lorebook import Lorebook
from app.services.account_access import visible_authors

class CharacterLorebookRepository:
    def get_lorebooks(self, session: Session, character_id: uuid.UUID, *, viewer_id: uuid.UUID | None = None) -> List[Lorebook]:
        statement = (
            select(Lorebook)
            .join(CharacterLorebook, Lorebook.id == CharacterLorebook.lorebook_id)
            .where(CharacterLorebook.character_id == character_id)
        )
        if viewer_id is not None:
            statement = statement.where(visible_authors(session, viewer_id, Lorebook.user_id))
        return list(session.exec(statement).all())

    def get_characters_by_lorebook(self, session: Session, lorebook_id: uuid.UUID, user_id: uuid.UUID) -> List[Character]:
        statement = (
            select(Character)
            .join(CharacterLorebook, Character.id == CharacterLorebook.character_id)
            .options(selectinload(Character.tags))
            .where(CharacterLorebook.lorebook_id == lorebook_id, Character.user_id == user_id)
        )
        return list(session.exec(statement).all())

    def link_lorebook(
        self, session: Session, character_id: uuid.UUID, lorebook_id: uuid.UUID
    ) -> CharacterLorebook:
        link = CharacterLorebook(character_id=character_id, lorebook_id=lorebook_id)
        session.add(link)
        session.commit()
        session.refresh(link)
        return link

    def unlink_lorebook(
        self, session: Session, character_id: uuid.UUID, lorebook_id: uuid.UUID
    ) -> bool:
        statement = select(CharacterLorebook).where(
            CharacterLorebook.character_id == character_id,
            CharacterLorebook.lorebook_id == lorebook_id
        )
        link = session.exec(statement).first()
        if link:
            session.delete(link)
            session.commit()
            return True
        return False

character_lorebook_repo = CharacterLorebookRepository()
