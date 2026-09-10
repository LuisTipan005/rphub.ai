from sqlmodel import SQLModel
from sqlalchemy.orm import configure_mappers
from app.models import *

try:
    configure_mappers()
    print("✅ Relaciones resueltas correctamente\n")
except Exception as e:
    print(f"❌ ERROR en relaciones: {type(e).__name__}: {e}")
    exit(1)

print("Tablas registradas:")
for table_name in SQLModel.metadata.tables.keys():
    print(f"  - {table_name}")