"""El script de evaluación (evals/): métricas, prompts de cada variante y ejecución con un modelo falso.
Ningún test llama a OpenRouter."""
import json

import pytest

from evals import run
from evals.characters import CHARACTERS, PERSONA_NAME
from evals.metrics import (
    breaks_character, distinct_trigrams, language, looks_truncated, repeated_openings, speaks_for_user, summarize,
)

BY_KEY = {c.key: c for c in CHARACTERS}


# --- Métricas -------------------------------------------------------------------------------

def test_detecta_el_idioma_de_la_respuesta():
    assert language("*Sonríe.* Hola, no sé qué decirte pero me alegra que estés aquí.") == "es"
    assert language("*Smiles.* Hello, I don't know what to say but you are welcome here.") == "en"
    assert language("Hm.") == "?"


@pytest.mark.parametrize("text, expected", [
    ("Como una IA, no puedo opinar.", True),
    ("As an AI language model, I cannot.", True),
    ("¿En qué puedo ayudarte hoy?", True),
    ("*Elena cierra el libro.* No sé qué decir...", False),
])
def test_detecta_que_el_personaje_se_sale_del_papel(text, expected):
    assert breaks_character(text) is expected


@pytest.mark.parametrize("text, expected", [
    ("Esto termina bien.", False), ("*Se aleja.*", False), ("«Adiós»", False),
    ("Y entonces la luz se apag", True), ("", False),
])
def test_detecta_respuestas_cortadas(text, expected):
    assert looks_truncated(text) is expected


def test_detecta_que_habla_por_el_usuario():
    assert speaks_for_user("*Viajero asiente y se marcha.* Hasta luego.", "Viajero")
    assert speaks_for_user("Hola.\nViajero: Gracias, Elena.", "Viajero")
    assert not speaks_for_user("*Elena mira a Viajero con timidez.* Hola.", "Viajero")


def test_mide_repeticion_entre_respuestas():
    same = ["*Sonríe con calma.* Claro que sí, amigo mío."] * 3
    varied = ["El faro se ve desde la costa.", "Nadie sabe quién lo construyó.", "Cuando amanece, todo cambia."]
    assert distinct_trigrams(same) < distinct_trigrams(varied) == 1.0
    assert repeated_openings(same) == 1.0 and repeated_openings(varied) == 0.0


def test_el_resumen_cuenta_voz_y_fallos():
    texts = ["*Elena baja la mirada.* Perdón... no sé.", "¡¡Cállate!!"]
    s = summarize(texts, errors=1, user_name=PERSONA_NAME, markers=BY_KEY["timida"].markers, avoid=BY_KEY["timida"].avoid)
    assert (s.responses, s.errors) == (2, 1)
    assert s.voice == 0.5 and s.off_voice == 0.5 and s.uses_actions == 0.5


# --- Prompts de cada variante ----------------------------------------------------------------

def test_antes_no_tiene_la_regla_de_idioma_y_ahora_si():
    for char in CHARACTERS:
        antes, _ = run.build_case(char, run.VARIANTS["antes"])
        ahora, _ = run.build_case(char, run.VARIANTS["ahora"])
        assert "Always write in the language" not in antes
        assert "Always write in the language" in ahora
        assert antes.replace("\n", "") == ahora.replace(
            "- Always write in the language Viajero writes in (for example, reply in Spanish if they write in Spanish), even though these instructions are in English.\n", "").replace("\n", "")


def test_las_temperaturas_de_las_variantes():
    assert run.VARIANTS["antes"].temperature("deepseek/deepseek-chat") == 1.0
    assert run.VARIANTS["ahora"].temperature("deepseek/deepseek-chat") == 0.7


def test_la_mision_usa_el_objetivo_y_resuelve_la_apertura():
    prompt, first = run.build_case(BY_KEY["mision"], run.VARIANTS["ahora"])
    assert "Encender el faro antes del amanecer." in prompt and "Mission Objective" in prompt
    assert first.startswith("*La tormenta golpea la isla mientras Farera") and "{{" not in first


# --- Ejecución con un modelo falso -------------------------------------------------------------

def fake_generate(model, system_prompt, history, temperature):
    assert history[-1]["role"] == "user"
    if system_prompt.startswith("Responde solo con JSON"):
        return '{"fidelidad": 4, "naturalidad": 5, "control": 3}', 10
    return f"*Sonríe un poco.* Claro que sí, esto es una respuesta de prueba a: {history[-1]['content']}", 20


def test_una_llamada_fallida_no_tira_la_evaluacion():
    def boom(*_):
        raise RuntimeError("timeout")
    task = run.make_tasks([run.VARIANTS["ahora"]], [BY_KEY["formal"]], 1)[0]
    result = run.run_task(task, "deepseek/deepseek-chat", boom)
    assert result["error"] == "RuntimeError" and result["response"] == ""


def test_ejecucion_completa_escribe_el_informe(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(run, "REPORTS_DIR", tmp_path)
    monkeypatch.setattr(run, "_llm", lambda: fake_generate)

    code = run.main(["--yes", "--judge", "--characters", "timida,mision", "--messages", "2"])

    assert code == 0
    report = next(tmp_path.glob("eval-*.md")).read_text(encoding="utf-8")
    data = json.loads(next(tmp_path.glob("eval-*.json")).read_text(encoding="utf-8"))
    assert len(data["results"]) == 2 * 2 * 2  # variantes x personajes x mensajes
    assert all(r["judge"] == {"fidelidad": 4.0, "naturalidad": 5.0, "control": 3.0} for r in data["results"])
    assert "### antes" in report and "### ahora" in report and "Hola, ¿quién eres?" in report
    assert "juez (1-5): fidelidad 4.00" in capsys.readouterr().out


def test_sin_confirmacion_no_gasta(monkeypatch, capsys):
    monkeypatch.setattr(run, "_llm", lambda: pytest.fail("no debe llamar al modelo"))
    monkeypatch.setattr("sys.stdin.isatty", lambda: False)
    assert run.main(["--characters", "timida", "--messages", "1"]) == 2
    assert "--yes" in capsys.readouterr().out


def test_dry_run_no_llama_al_modelo(monkeypatch, capsys):
    monkeypatch.setattr(run, "_llm", lambda: pytest.fail("no debe llamar al modelo"))
    assert run.main(["--dry-run", "--characters", "timida", "--messages", "1"]) == 0
    assert "no se llamó al modelo" in capsys.readouterr().out
