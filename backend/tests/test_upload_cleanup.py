"""Los avatares reemplazados o de entidades borradas se eliminan del disco.

Los archivos de /uploads son públicos: si quedaran en el disco, una foto que el
usuario cambió o borró seguiría accesible por su URL.
"""
import uuid

import pytest

from app.core import file_utils

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


@pytest.fixture(autouse=True)
def upload_dir(tmp_path, monkeypatch):
    """Los tests escriben en una carpeta temporal, nunca en backend/uploads."""
    monkeypatch.setattr(file_utils, "UPLOAD_DIR", tmp_path)
    return tmp_path


def _upload(client, url):
    resp = client.post(url, files={"file": ("foto.png", PNG, "image/png")})
    assert resp.status_code == 200, resp.text
    return resp.json()["avatar_url"]


def _file(upload_dir, avatar_url):
    return upload_dir / avatar_url.removeprefix("/uploads/")


def _new_character(user, name="Faro"):
    resp = user.client.post("/api/characters/", json={"name": name, "visibility": "public"})
    assert resp.status_code in (200, 201), resp.text
    return resp.json()["id"]


def _new_persona(user):
    resp = user.client.post("/api/personas/", json={"name": "Viajero"})
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


# --- Personajes ------------------------------------------------------------------------

def test_replacing_a_character_avatar_deletes_the_old_file(alice, upload_dir):
    character_id = _new_character(alice)
    first = _upload(alice.client, f"/api/characters/{character_id}/avatar")
    second = _upload(alice.client, f"/api/characters/{character_id}/avatar")

    assert not _file(upload_dir, first).exists()
    assert _file(upload_dir, second).exists()


def test_deleting_a_character_deletes_its_avatar(alice, upload_dir):
    character_id = _new_character(alice)
    avatar = _upload(alice.client, f"/api/characters/{character_id}/avatar")

    assert alice.client.delete(f"/api/characters/{character_id}").status_code == 200

    assert not _file(upload_dir, avatar).exists()


def test_changing_avatar_url_by_patch_deletes_the_uploaded_file(alice, upload_dir):
    character_id = _new_character(alice)
    avatar = _upload(alice.client, f"/api/characters/{character_id}/avatar")

    resp = alice.client.patch(f"/api/characters/{character_id}", json={"avatar_url": "https://example.com/a.png"})
    assert resp.status_code == 200

    assert not _file(upload_dir, avatar).exists()


def test_failed_deletion_keeps_the_avatar(alice, bob, upload_dir):
    character_id = _new_character(alice)
    avatar = _upload(alice.client, f"/api/characters/{character_id}/avatar")

    assert bob.client.delete(f"/api/characters/{character_id}").status_code == 403

    assert _file(upload_dir, avatar).exists()


def test_pointing_to_someone_elses_photo_does_not_allow_deleting_it(alice, bob, upload_dir):
    """Bob apunta su personaje a la foto de Alice y luego lo borra: la foto de Alice sigue."""
    alice_character = _new_character(alice)
    alice_avatar = _upload(alice.client, f"/api/characters/{alice_character}/avatar")
    bob_character = _new_character(bob, "Copia")

    assert bob.client.patch(f"/api/characters/{bob_character}", json={"avatar_url": alice_avatar}).status_code == 200
    assert bob.client.patch(f"/api/characters/{bob_character}", json={"avatar_url": None}).status_code == 200
    assert bob.client.patch(f"/api/characters/{bob_character}", json={"avatar_url": alice_avatar}).status_code == 200
    assert bob.client.delete(f"/api/characters/{bob_character}").status_code == 200

    assert _file(upload_dir, alice_avatar).exists()


# --- Personas y usuario -----------------------------------------------------------------

def test_persona_avatar_is_replaced_and_deleted_with_the_persona(alice, upload_dir):
    persona_id = _new_persona(alice)
    first = _upload(alice.client, f"/api/personas/{persona_id}/avatar")
    second = _upload(alice.client, f"/api/personas/{persona_id}/avatar")
    assert not _file(upload_dir, first).exists()

    assert alice.client.delete(f"/api/personas/{persona_id}").status_code == 200

    assert not _file(upload_dir, second).exists()


def test_replacing_the_user_avatar_deletes_the_old_file(alice, upload_dir):
    first = _upload(alice.client, "/api/users/me/avatar")
    second = _upload(alice.client, "/api/users/me/avatar")

    assert not _file(upload_dir, first).exists()
    assert _file(upload_dir, second).exists()


# --- Defensa del helper -----------------------------------------------------------------

@pytest.mark.parametrize("make_url", [
    # "{owner}_/.." vuelve a characters/ y el siguiente ".." sale a la carpeta raíz
    lambda owner: f"/uploads/characters/{owner}_/../../secreto.txt",
    lambda owner: f"/uploads/characters/{owner}_\\..\\..\\secreto.txt",
    lambda owner: f"/uploads/characters/{owner}_../../secreto.txt",
    lambda owner: f"/uploads/personas/{owner}_foto.png",  # otra carpeta
    lambda owner: f"/uploads/characters/{uuid.uuid4()}_foto.png",  # otro dueño
    lambda owner: f"https://example.com/{owner}_foto.png",
])
def test_delete_owned_upload_never_leaves_its_folder_or_owner(upload_dir, make_url):
    owner = uuid.uuid4()
    outside = upload_dir / "secreto.txt"
    outside.write_text("no borrar")
    (upload_dir / "personas").mkdir()
    other_folder = upload_dir / "personas" / f"{owner}_foto.png"
    other_folder.write_bytes(PNG)

    file_utils.delete_owned_upload(make_url(owner), "characters", owner)

    assert outside.exists()
    assert other_folder.exists()


def test_delete_owned_upload_ignores_missing_files(upload_dir):
    owner = uuid.uuid4()
    file_utils.delete_owned_upload(f"/uploads/characters/{owner}_ya-no-existe.png", "characters", owner)
