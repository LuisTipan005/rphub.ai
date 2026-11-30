"""Al borrar un chat también se borran sus memorias de ChromaDB."""
import pytest

from app.repositories import chroma_repository


class RecordingCollection:
    def __init__(self, fail: bool = False):
        self.deletes: list[dict] = []
        self.fail = fail

    def delete(self, **kwargs):
        if self.fail:
            raise RuntimeError("ChromaDB no disponible")
        self.deletes.append(kwargs)


@pytest.fixture
def memories(monkeypatch):
    collection = RecordingCollection()
    monkeypatch.setattr(chroma_repository, "get_memories_collection", lambda: collection)
    return collection


def test_deleting_a_chat_deletes_its_memory_vectors(alice, make_chat, memories):
    chat_id = make_chat(alice)

    assert alice.client.delete(f"/api/chats/{chat_id}").status_code == 200

    assert memories.deletes == [{"where": {"chat_id": str(chat_id)}}]
    assert alice.client.get(f"/api/chats/{chat_id}").status_code == 404


def test_cannot_delete_someone_elses_chat_or_its_memories(alice, bob, make_chat, memories):
    chat_id = make_chat(alice)

    assert bob.client.delete(f"/api/chats/{chat_id}").status_code == 404

    assert memories.deletes == []
    assert alice.client.get(f"/api/chats/{chat_id}").status_code == 200


def test_chroma_failure_does_not_undo_the_chat_deletion(alice, make_chat, monkeypatch, caplog):
    monkeypatch.setattr(chroma_repository, "get_memories_collection", lambda: RecordingCollection(fail=True))
    chat_id = make_chat(alice)

    assert alice.client.delete(f"/api/chats/{chat_id}").status_code == 200

    assert alice.client.get(f"/api/chats/{chat_id}").status_code == 404
    assert str(chat_id) in caplog.text  # queda registrado para limpiarlo a mano
