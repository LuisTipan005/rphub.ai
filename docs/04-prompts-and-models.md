[⬅️ Volver al Índice Principal](../README.md)

# 04. Modelos & Prompts

Lógica de prompts, contexto de memoria y parámetros.

> Documentación en construcción.

## Evaluar la calidad de las respuestas

`backend/evals/` compara, con los mismos personajes y mensajes, dos configuraciones del chat: **antes** (temperatura 1,0 y prompt sin la regla de idioma) y **ahora** (temperatura recomendada del modelo y prompt actual). Usa el mismo `build_system_prompt` que la aplicación y no toca la base de datos.

```sh
cd backend
python -m evals.run --dry-run        # muestra los prompts y cuántas llamadas haría; no llama al modelo
python -m evals.run --yes            # ejecuta: 2 variantes x 6 personajes x 6 mensajes = 72 llamadas
python -m evals.run --yes --judge    # además un modelo puntúa cada respuesta (+72 llamadas)
python -m evals.run --yes --characters timida,formal --messages 3 --model meta-llama/llama-3.3-70b-instruct
```

Ejecutarlo gasta créditos de OpenRouter, por eso exige `--yes`. Deja un informe en `backend/eval_reports/` (ignorado por git) con una tabla de métricas y **todas las respuestas**, para leerlas una al lado de la otra.

| Métrica | Qué mide | Mejor |
|---|---|---|
| español | respuestas en el idioma del usuario | más |
| rompe | dice ser una IA o ofrece ayuda de asistente | menos |
| habla x ti | narra o dialoga como el usuario | menos |
| cortada | termina sin cierre (límite de tokens) | menos |
| acciones | usa *asteriscos* para las acciones | más |
| voz / fuera voz | expresiones propias del personaje / que no encajan con él | más / menos |
| repite | trigramas repetidos entre respuestas | menos |

Son heurísticas baratas: sirven para comparar configuraciones y para elegir qué respuestas leer, no para sustituir la lectura. Los personajes y mensajes están en `backend/evals/characters.py`; incluyen uno con la personalidad de una sola palabra para ver cuánto empeora una personalidad corta.
