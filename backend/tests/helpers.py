import json


def sse_events(response) -> list[dict]:
    """Eventos `data: {...}` de una respuesta text/event-stream."""
    return [json.loads(line[len("data: "):]) for line in response.text.splitlines() if line.startswith("data: ")]


def error_code(response) -> str:
    """Código de error del formato {"error": {"code": ...}} que devuelve AppException."""
    return response.json()["error"]["code"]
