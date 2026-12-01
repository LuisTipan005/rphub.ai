import logging
import os
import shutil
import uuid

from pathlib import Path
from fastapi import UploadFile
from app.core.exceptions import AppException

# Ruta base del proyecto (carpeta backend)
BASE_DIR = Path(__file__).resolve().parent.parent.parent
UPLOAD_DIR = BASE_DIR / "uploads"

logger = logging.getLogger(__name__)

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
    Saves uploaded file to uploads/folder/
    Returns relative URL for DB storage.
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


def delete_owned_upload(url: str | None, folder: str, owner_id: uuid.UUID) -> None:
    """Borra del disco un archivo subido con `save_upload_file`, si pertenece a `owner_id`.

    Los archivos de /uploads son públicos: si no se borran, una foto reemplazada o de
    un personaje eliminado sigue accesible por su URL. Se llama después del commit.

    Solo borra si la URL es /uploads/<folder>/<owner_id>_<...>. `avatar_url` también se
    puede fijar con un PATCH, así que sin esta comprobación alguien podría apuntar su
    personaje a la foto de otro usuario y borrarla al eliminar el suyo.
    """
    prefix = f"/uploads/{folder}/"
    if not url or not url.startswith(prefix):
        return  # vacía o externa (http...): no es un archivo nuestro
    name = url[len(prefix):]
    if not name.startswith(f"{owner_id}_") or "/" in name or "\\" in name:
        return
    folder_dir = (UPLOAD_DIR / folder).resolve()
    path = (folder_dir / name).resolve()
    if path.parent != folder_dir:
        return
    try:
        path.unlink(missing_ok=True)
    except OSError:
        logger.exception("No se pudo borrar el archivo subido %s", path)


def replace_owned_upload(old_url: str | None, new_url: str | None, folder: str, owner_id: uuid.UUID) -> None:
    """Tras cambiar un avatar, borra el archivo anterior si ya no se usa."""
    if old_url and old_url != new_url:
        delete_owned_upload(old_url, folder, owner_id)
