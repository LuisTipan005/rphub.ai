import os
from dotenv import load_dotenv

load_dotenv()
DATABASE_URL= os.getenv("DATABASE_URL")
JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY")
OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY")

if not DATABASE_URL:
    raise ValueError("DATABASE_URL no está definido")
if not JWT_SECRET_KEY:
    raise ValueError("JWT_SECRET_KEY no está definido")
if not OPENROUTER_API_KEY:
    raise ValueError("OPENROUTER_API_KEY no está definido")