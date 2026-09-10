import sys
import os

sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from app.db.postgres import engine
from sqlmodel import Session, select
from app.models.tag import Tag

TAGS_TO_SEED = [
    "Fantasía", "Ciencia Ficción", "Romance", "Aventura", "Misterio",
    "Terror", "Comedia", "Drama", "Acción", "NSFW", "SFW",
    "Histórico", "Cyberpunk", "Steampunk", "Magia", "Vampiros",
    "RPG", "Realista", "Anime"
]

def seed():
    with Session(engine) as session:
        existing_tags = {t.name for t in session.exec(select(Tag)).all()}
        
        added = 0
        for tag_name in TAGS_TO_SEED:
            if tag_name not in existing_tags:
                new_tag = Tag(name=tag_name)
                session.add(new_tag)
                added += 1
                
        session.commit()
        print(f"Added {added} new tags.")

if __name__ == "__main__":
    seed()
