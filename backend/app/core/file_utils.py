import os
import shutil
import uuid

from pathlib import Path
from fastapi import UploadFile
from app.core.exceptions import AppException

# Ruta base del proyecto (carpeta backend)
BASE_DIR = Path(__file__).resolve().parent.parent.parent
UPLOAD_DIR = BASE_DIR / "uploads"

ALLOWED_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif"}
MAX_FILE_SIZE = 5 * 1024 * 1024  # 5 MB

async def validate_avatar_upload(file: UploadFile) -> bytes:
    if file.content_type not in ALLOWED_CONTENT_TYPES:
        raise AppException(400, "INVALID_FILE_TYPE", "Solo se permiten imágenes JPEG, PNG, WEBP o GIF.")
    
    contents = await file.read()
    if len(contents) > MAX_FILE_SIZE:
        raise AppException(400, "FILE_TOO_LARGE", "El archivo excede el tamaño máximo de 5MB.")
    
    return contents

def verify_real_image_type(contents: bytes) -> str:
    """
    Inspecciona los primeros bytes (magic numbers) para detectar el formato real.
    0 dependencias y 100% compatible con Windows/Linux.
    """
    if contents.startswith(b'\xFF\xD8\xFF'):
        return "jpeg"
    elif contents.startswith(b'\x89PNG\r\n\x1a\n'):
        return "png"
    elif contents.startswith(b'GIF87a') or contents.startswith(b'GIF89a'):
        return "gif"
    elif contents.startswith(b'RIFF') and len(contents) > 12 and contents[8:12] == b'WEBP':
        return "webp"
    
    raise AppException(400, "INVALID_FILE_CONTENT", "El archivo no es una imagen válida o el formato no está soportado.")

def generate_safe_filename(detected_type: str) -> str:
    return f"{uuid.uuid4()}.{detected_type}"

async def save_upload_file(upload_file: UploadFile, folder: str, prefix_id: uuid.UUID) -> str:
    """
    Guarda un archivo subido en la carpeta uploads/folder/
    Retorna la URL relativa para guardar en la BD.
    """
    contents = await validate_avatar_upload(upload_file)
    detected_type = verify_real_image_type(contents)
    
    # Prefix ID + safe filename to avoid collisions and keep things organized
    safe_filename = f"{prefix_id}_{generate_safe_filename(detected_type)}"
    
    target_folder = UPLOAD_DIR / folder
    target_folder.mkdir(parents=True, exist_ok=True)
    file_path = target_folder / safe_filename
    
    with open(file_path, "wb") as f:
        f.write(contents)
        
    return f"/uploads/{folder}/{safe_filename}"
