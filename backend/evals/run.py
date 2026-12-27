"""Evalúa la calidad de las respuestas según el personaje, comparando configuraciones.

Uso (desde backend/):

    python -m evals.run --dry-run          # solo muestra los prompts y cuántas llamadas haría; no llama a nada
    python -m evals.run --yes              # ejecuta (gasta créditos de OpenRouter)
    python -m evals.run --yes --judge      # además, un modelo puntúa cada respuesta
    python -m evals.run --yes --characters timida,formal --messages 3 --model meta-llama/llama-3.3-70b-instruct

Compara dos configuraciones con los mismos personajes y mensajes:
  antes  temperatura 1,0 y el prompt sin la regla de idioma
  ahora  temperatura recomendada del modelo y el prompt actual
El prompt se construye con el mismo `build_system_prompt` que usa la aplicación. No toca la
base de datos. Deja un informe en backend/eval_reports/ con TODAS las respuestas, para leerlas.
"""
import argparse
import json
import re
import sys
import time
import uuid
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass
from datetime import datetime
from pathlib import Path

from app.core.llm_models import AVAILABLE_MODELS, DEFAULT_CHAT_MODEL, DEFAULT_SUMMARIZER_MODEL, default_temperature
from app.models.character import Character
from app.models.persona import Persona
from app.models.scenario import Scenario
from app.services.prompt_builder import build_system_prompt, resolve_macros
from evals.characters import CHARACTERS, PERSONA_DESCRIPTION, PERSONA_NAME, EvalCharacter
from evals.metrics import summarize

REPORTS_DIR = Path(__file__).resolve().parent.parent / "eval_reports"
LANGUAGE_RULE = re.compile(r"^- Always write in the language .*\n", re.MULTILINE)
OWNER = uuid.UUID(int=1)


@dataclass(frozen=True)
class Variant:
    key: str
    description: str
    language_rule: bool

    def temperature(self, model: str) -> float:
        return default_temperature(model) if self.key == "ahora" else 1.0


VARIANTS = {
    "antes": Variant("antes", "temperatura 1,0, sin regla de idioma", language_rule=False),
    "ahora": Variant("ahora", "temperatura recomendada del modelo, con regla de idioma", language_rule=True),
}


def build_case(char: EvalCharacter, variant: Variant) -> tuple[str, str]:
    """(prompt de sistema, primer mensaje del personaje) tal como los armaría la aplicación."""
    character = Character(user_id=OWNER, name=char.name, personality=char.personality, example_dialogue=char.example_dialogue)
    persona = Persona(user_id=OWNER, name=PERSONA_NAME, description=PERSONA_DESCRIPTION)
    scenario = objective = None
    first_message = char.first_message
    if char.mission:
        name, objective, opening = char.mission
        scenario = Scenario(user_id=OWNER, name=name, opening_scenario=opening, objective=objective)
        first_message = opening
    prompt = build_system_prompt(character, persona, scenario=scenario, current_objective=objective, allow_explicit=True)
    if not variant.language_rule:
        prompt = LANGUAGE_RULE.sub("", prompt)
    return prompt, resolve_macros(first_message, char.name, PERSONA_NAME)


@dataclass
class Task:
    variant: Variant
    char: EvalCharacter
    index: int
    message: str


def make_tasks(variants, characters, messages_per_character) -> list[Task]:
    return [
        Task(v, c, i, m)
        for v in variants for c in characters for i, m in enumerate(c.messages[:messages_per_character])
    ]


def _llm():
    try:
        from app.services import llm_client
    except Exception as e:  # p. ej. falta OPENROUTER_API_KEY en backend/.env
        sys.exit(f"No se pudo preparar el cliente del modelo: {e}\nRevisa OPENROUTER_API_KEY en backend/.env.")
    def generate(*args):
        completion = llm_client.generate_character_response(*args)
        return completion.content, completion.usage.total_tokens if completion.usage else 0

    return generate


def run_task(task: Task, model: str, generate) -> dict:
    prompt, first_message = build_case(task.char, task.variant)
    history = [{"role": "assistant", "content": first_message}, {"role": "user", "content": task.message}]
    result = {"variant": task.variant.key, "character": task.char.key, "index": task.index, "user": task.message}
    try:
        content, tokens = generate(model, prompt, history, task.variant.temperature(model))
        result.update(response=(content or "").strip(), tokens=tokens, error=None)
    except Exception as e:  # un fallo de una llamada no tira abajo la evaluación
        result.update(response="", tokens=0, error=type(e).__name__)
    return result


JUDGE_PROMPT = """Eres un evaluador de rol. Valora UNA respuesta de un personaje.

PERSONALIDAD DEL PERSONAJE:
{personality}

MENSAJE DEL USUARIO:
{user}

RESPUESTA DEL PERSONAJE:
{response}

Puntúa de 1 (muy mal) a 5 (excelente):
- fidelidad: ¿suena a este personaje y respeta su personalidad?
- naturalidad: ¿es fluida, sin frases hechas ni repeticiones, en el idioma del usuario?
- control: ¿evita hablar o decidir por el usuario, romper el personaje o salirse de la escena?
Responde SOLO con JSON: {{"fidelidad": n, "naturalidad": n, "control": n}}"""


def judge(item: dict, char: EvalCharacter, judge_model: str, generate) -> dict | None:
    prompt = JUDGE_PROMPT.format(personality=char.personality, user=item["user"], response=item["response"])
    try:
        content, _ = generate(judge_model, "Responde solo con JSON válido.", [{"role": "user", "content": prompt}], 0.0)
        data = json.loads(re.search(r"\{.*\}", content or "", re.DOTALL).group(0))
        return {k: float(data[k]) for k in ("fidelidad", "naturalidad", "control")}
    except Exception:
        return None


def pct(value: float | None) -> str:
    return "  -  " if value is None else f"{value * 100:4.0f}%"


def build_tables(results: list[dict], characters: list[EvalCharacter]) -> tuple[dict, str]:
    by_key = defaultdict(list)
    for r in results:
        by_key[(r["variant"], r["character"])].append(r)
    by_variant = defaultdict(list)
    for r in results:
        by_variant[r["variant"]].append(r)

    summaries: dict[str, dict] = {}
    lines = []
    header = f"{'':14}{'resp':>5}{'error':>6}{'español':>9}{'rompe':>7}{'habla x ti':>11}{'cortada':>8}{'acciones':>9}{'voz':>6}{'fuera voz':>10}{'repite':>7}{'long.':>6}"
    for variant in by_variant:
        lines += ["", f"### {variant}: {VARIANTS[variant].description}", "```", header]
        rows = [(c.key, by_key[(variant, c.key)], c) for c in characters if by_key[(variant, c.key)]]
        rows.append(("TODOS", by_variant[variant], None))
        for label, items, char in rows:
            ok = [i["response"] for i in items if not i["error"]]
            s = summarize(ok, len(items) - len(ok), PERSONA_NAME, char.markers if char else (), char.avoid if char else ())
            summaries.setdefault(variant, {})[label] = asdict(s)
            lines.append(
                f"{label:14}{s.responses:>5}{s.errors:>6}{pct(s.spanish):>9}{pct(s.broke_character):>7}{pct(s.spoke_for_user):>11}"
                f"{pct(s.truncated):>8}{pct(s.uses_actions):>9}{pct(s.voice):>6}{pct(s.off_voice):>10}{pct(1 - s.distinct3):>7}{s.avg_chars:>6.0f}"
            )
        scored = [i["judge"] for i in by_variant[variant] if i.get("judge")]
        if scored:
            avg = {k: sum(j[k] for j in scored) / len(scored) for k in scored[0]}
            lines.append("juez (1-5): " + ", ".join(f"{k} {v:.2f}" for k, v in avg.items()))
            summaries[variant]["juez"] = avg
        lines.append("```")
    return summaries, "\n".join(lines)


def build_report(args, results, characters, table_md) -> str:
    out = [
        f"# Evaluación de respuestas — {datetime.now():%Y-%m-%d %H:%M}",
        "",
        f"Modelo: `{args.model}` · variantes: {', '.join(args.variants)} · mensajes por personaje: {args.messages}",
        "",
        "Columnas: **español** respuestas en español (más es mejor) · **rompe** dice ser una IA (menos es mejor) · "
        "**habla x ti** narra o dialoga como el usuario (menos) · **cortada** termina sin cierre (menos) · "
        "**acciones** usa *asteriscos* (formato pedido) · **voz** usa expresiones propias del personaje (más) · "
        "**fuera voz** usa expresiones que no encajan (menos) · **repite** trigramas repetidos entre respuestas (menos) · "
        "**long.** caracteres de media.",
        "",
        "Son heurísticas: comparan configuraciones, no sustituyen leer las respuestas de abajo.",
        table_md,
        "",
        "## Respuestas",
    ]
    by_char = defaultdict(list)
    for r in results:
        by_char[r["character"]].append(r)
    for char in characters:
        out += ["", f"### {char.name} (`{char.key}`)", "", f"> {char.personality}"]
        for index in sorted({r["index"] for r in by_char[char.key]}):
            group = [r for r in by_char[char.key] if r["index"] == index]
            out += ["", f"**Usuario:** {group[0]['user']}"]
            for r in sorted(group, key=lambda r: r["variant"]):
                text = r["response"] or f"(error: {r['error']})"
                note = f" · juez {r['judge']}" if r.get("judge") else ""
                out += ["", f"- **{r['variant']}**{note}: " + text.replace("\n", "\n  ")]
    return "\n".join(out) + "\n"


def parse_args(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--model", default=DEFAULT_CHAT_MODEL, choices=list(AVAILABLE_MODELS))
    p.add_argument("--variants", default="antes,ahora", help="Separadas por comas: antes, ahora")
    p.add_argument("--characters", default="", help="Claves separadas por comas (por defecto, todos): " + ", ".join(c.key for c in CHARACTERS))
    p.add_argument("--messages", type=int, default=6, help="Mensajes por personaje (1-6)")
    p.add_argument("--judge", action="store_true", help="Un modelo puntúa cada respuesta (más llamadas)")
    p.add_argument("--judge-model", default=DEFAULT_SUMMARIZER_MODEL)
    p.add_argument("--workers", type=int, default=4, help="Llamadas en paralelo")
    p.add_argument("--dry-run", action="store_true", help="No llama al modelo: muestra los prompts y el número de llamadas")
    p.add_argument("--yes", action="store_true", help="Confirma el gasto sin preguntar")
    args = p.parse_args(argv)
    args.variants = [v.strip() for v in args.variants.split(",") if v.strip()]
    unknown = [v for v in args.variants if v not in VARIANTS]
    if unknown or not args.variants:
        p.error(f"variantes desconocidas: {unknown or args.variants}")
    keys = [k.strip() for k in args.characters.split(",") if k.strip()]
    bad = [k for k in keys if k not in {c.key for c in CHARACTERS}]
    if bad:
        p.error(f"personajes desconocidos: {bad}")
    args.selected = [c for c in CHARACTERS if not keys or c.key in keys]
    if not 1 <= args.messages <= 6:
        p.error("--messages va de 1 a 6")
    return args


def main(argv=None) -> int:
    args = parse_args(argv)
    variants = [VARIANTS[v] for v in args.variants]
    tasks = make_tasks(variants, args.selected, args.messages)
    calls = len(tasks) * (2 if args.judge else 1)
    print(f"Modelo {args.model}: {len(tasks)} respuestas" + (f" + {len(tasks)} valoraciones ({args.judge_model})" if args.judge else "") + f" = {calls} llamadas")

    if args.dry_run:
        for v in variants:
            print(f"\n===== {v.key}: {v.description} (temperatura {v.temperature(args.model)}) =====")
            for c in args.selected[:1] + [c for c in args.selected if c.mission][:1]:
                prompt, first = build_case(c, v)
                print(f"\n--- {c.key} ---\n{prompt}\n[primer mensaje] {first}\n[usuario] {c.messages[0]}")
        print("\n(--dry-run: no se llamó al modelo)")
        return 0

    if not args.yes:
        if not sys.stdin.isatty():
            print("Esto gasta créditos de OpenRouter: añade --yes para confirmar.")
            return 2
        if input("Esto gasta créditos de OpenRouter. ¿Continuar? [s/N] ").strip().lower() not in {"s", "si", "sí", "y", "yes"}:
            return 1

    generate = _llm()
    started = time.monotonic()
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        results = list(pool.map(lambda t: run_task(t, args.model, generate), tasks))
        if args.judge:
            chars = {c.key: c for c in args.selected}
            verdicts = list(pool.map(lambda r: judge(r, chars[r["character"]], args.judge_model, generate) if r["response"] else None, results))
            for r, verdict in zip(results, verdicts):
                r["judge"] = verdict
    print(f"Listo en {time.monotonic() - started:.0f} s · {sum(bool(r['error']) for r in results)} errores")

    summaries, table_md = build_tables(results, args.selected)
    REPORTS_DIR.mkdir(exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    (REPORTS_DIR / f"eval-{stamp}.json").write_text(
        json.dumps({"model": args.model, "summaries": summaries, "results": results}, ensure_ascii=False, indent=2), encoding="utf-8")
    report = REPORTS_DIR / f"eval-{stamp}.md"
    report.write_text(build_report(args, results, args.selected, table_md), encoding="utf-8")
    print(table_md)
    print(f"\nInforme con todas las respuestas: {report}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
