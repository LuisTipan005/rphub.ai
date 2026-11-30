# RPHub.ai — Misiones & Escenarios Vivos (Interactive Storylines)

**Estado:** Diseño aprobado, pendiente de implementación
**Fecha:** Agosto 2026
**Fase:** 1 (un solo character por misión; grupos de characters queda para una fase futura)

---

## 1. Concepto

Un catálogo de eventos o detonantes narrativos predefinidos, listos para jugar en un solo clic, sin necesidad de escribir introducciones manuales.

### Flujo de juego

1. **Selección del escenario** — el usuario elige una situación predefinida (ej. "Infiltración en Arasaka Tower", "Cena Diplomática en el Castillo Carmesí").
2. **Emparejamiento** — el usuario selecciona qué character de su colección vivirá esa misión (Fase 1: un solo character).
3. **Inyección de reglas** — el sistema carga automáticamente las facciones, el mapa y los peligros del escenario vía lorebooks vinculados, garantizando que el bot respete el objetivo común durante toda la aventura.

### Validación de concepto

Se construyó un prototipo aislado (FastAPI + SQLite standalone) para validar el flujo end-to-end antes de tocar la arquitectura principal. El prototipo confirmó que el concepto funciona bien en la práctica: selección en 1 clic, contexto inyectado automáticamente, respuestas coherentes con el objetivo de la misión.

**Decisión de diseño tomada tras el prototipo:** el prototipo usó un campo JSON de "reglas ocultas" inyectado siempre completo. Se descartó ese enfoque en favor de reutilizar el sistema de `LOREBOOKS`/`LOREBOOK_ENTRIES` ya existente, con activación semántica vía ChromaDB — más consistente con la arquitectura del proyecto y más eficiente en tokens (solo se inyectan las reglas relevantes al momento actual de la conversación, no todas siempre).

---

## 2. Modelo Entidad-Relación

```mermaid
erDiagram
    USERS ||--o{ SCENARIOS : "1:N"
    SCENARIOS ||--o{ SCENARIO_LOREBOOKS : "1:N"
    LOREBOOKS ||--o{ SCENARIO_LOREBOOKS : "1:N"
    SCENARIOS ||--o{ CHATS : "1:N (opcional)"

    SCENARIOS {
        uuid id PK
        uuid user_id FK
        string name
        text description
        text opening_scenario
        text objective
        string visibility
        datetime created_at
        datetime updated_at
    }

    SCENARIO_LOREBOOKS {
        uuid id PK
        uuid scenario_id FK
        uuid lorebook_id FK
    }
```

### Notas de diseño

- **`SCENARIOS` reutiliza el patrón de `CHARACTERS`**: `user_id` (dueño), `visibility` (`private`/`unlisted`/`public`, mismo enum ya existente). Un usuario puede crear y compartir sus propios escenarios, igual que hace con characters y lorebooks.
- **`opening_scenario`** (campo nuevo, independiente de `CHARACTERS.scenario`): el contexto inicial de la misión. Se mantiene separado del `scenario` propio del character porque responden preguntas distintas — uno es "¿en qué contexto vive este personaje normalmente?" (identidad fija), el otro es "¿qué situación específica estamos jugando ahora?" (variable, reutilizable entre distintos characters). Fusionarlos impediría reutilizar el mismo escenario con characters distintos.
- **`objective`**: el objetivo de la misión, se inyecta en el prompt bajo una sección `## Mission Objective (CRITICAL)`.
- **`SCENARIO_LOREBOOKS`**: tabla pivote N:M. Un escenario puede traer varios lorebooks predefinidos (facciones, mapa, peligros), reutilizando el sistema de `LOREBOOK_ENTRIES` con activación semántica ya existente.
- **`CHATS` gana una columna nueva:** `scenario_id` (nullable, FK a `scenarios.id`) — indica si el chat nació de una misión o de un inicio normal.

### Inmutabilidad del escenario en un chat

`scenario_id` solo se acepta en `POST /chats` (creación). No se puede cambiar el escenario de un chat ya existente — intentarlo vía `PATCH /chats/{id}` lanza una excepción explícita. Esto es consistente con otros elementos inmutables del sistema (ej. `first_message`, protegido con `CANNOT_DELETE_INITIAL`). Si el usuario quiere jugar otra misión, debe crear un chat nuevo.

```python
class CannotChangeScenarioException(AppException):
    def __init__(self):
        super().__init__(400, "CANNOT_CHANGE_SCENARIO", "No puedes cambiar el escenario de un chat ya existente.")
```

---

## 3. Endpoints propuestos

### Escenarios (`/scenarios`)

| Método | Endpoint | Descripción |
|---|---|---|
| GET | `/scenarios` | Listar escenarios (propios + públicos), según `visibility` |
| POST | `/scenarios` | Crear escenario nuevo |
| GET | `/scenarios/{id}` | Detalle completo de un escenario |
| PATCH | `/scenarios/{id}` | Editar escenario (solo autor) |
| DELETE | `/scenarios/{id}` | Eliminar escenario (solo autor) |

### Lorebooks del escenario (`/scenarios/{id}/lorebooks`)

| Método | Endpoint | Descripción |
|---|---|---|
| GET | `/scenarios/{id}/lorebooks` | Listar lorebooks vinculados al escenario |
| POST | `/scenarios/{id}/lorebooks` | Vincular un lorebook al escenario |
| DELETE | `/scenarios/{id}/lorebooks/{lorebookId}` | Desvincular un lorebook del escenario |

### Extensión de endpoint existente

```
POST /chats
Body: { persona_id, character_id, model, temperature, scenario_id? }
```

`scenario_id` es opcional y nuevo en el body. `PATCH /chats/{id}` NO acepta este campo (inmutable tras creación).

---

## 4. Flujo de `create_chat` extendido

```
Si scenario_id viene en el body de POST /chats:
  1. Trae el SCENARIO correspondiente
  2. Usa scenario.opening_scenario en vez de character.scenario para el contexto inicial del chat
  3. Por cada SCENARIO_LOREBOOKS del escenario → crea automáticamente un CHAT_LOREBOOKS activo
     (operación de una sola consulta + inserciones en lote, NO es N+1: se trata de un
     escenario específico con un número acotado de lorebooks, no un listado que crece)
  4. Guarda chat.scenario_id para referencia futura
```

---

## 5. Ajuste en `prompt_builder.py`

```python
def build_system_prompt(character, persona, active_lorebook_entries=None, relevant_memories=None, scenario=None):
    ...
    if scenario and scenario.objective:
        system_prompt += f"## Mission Objective (CRITICAL)\n{resolve(scenario.objective)}\n\n"
    ...
    # Tomado del prototipo: refuerza la naturaleza cooperativa de la misión
    system_prompt += f"- You and {user_name} are experiencing this mission together.\n"
    system_prompt += "- React dynamically to threats, environment, and progress towards the objective.\n"
```

---

## 6. Prevención de N+1

| Endpoint | Riesgo | Prevención |
|---|---|---|
| `GET /scenarios` (si muestra conteo de lorebooks por escenario en el listado) | Real — mismo patrón que el bug ya corregido en el feed de posts | Batch loading: una sola query con `WHERE scenario_id IN (...) GROUP BY scenario_id`, nunca un loop con una query por escenario |
| `POST /chats` con `scenario_id` | No aplica | Es una operación acotada a un solo escenario (traer sus lorebooks + insertar en lote), no un listado que escala con la cantidad de datos en el sistema |

### Función de batch loading a implementar en `scenario_repository.py`

```python
from sqlalchemy import func

def get_lorebook_counts_for_scenarios(session: Session, scenario_ids: list[uuid.UUID]) -> dict[uuid.UUID, int]:
    if not scenario_ids:
        return {}
    stmt = (
        select(ScenarioLorebook.scenario_id, func.count(ScenarioLorebook.id))
        .where(ScenarioLorebook.scenario_id.in_(scenario_ids))
        .group_by(ScenarioLorebook.scenario_id)
    )
    return {sid: count for sid, count in session.exec(stmt).all()}
```

---

## 7. Reutilización de infraestructura existente

Esta feature no requiere construir nada nuevo en la capa de IA — reutiliza:

- `services/llm_client.py` — sin cambios
- `services/prompt_builder.py` — extendido con parámetro `scenario` opcional
- Sistema de `LOREBOOKS`/`LOREBOOK_ENTRIES` + búsqueda semántica en ChromaDB — sin cambios, solo se vincula vía `SCENARIO_LOREBOOKS`
- `core/exceptions.py` — se agrega `CannotChangeScenarioException`
- Patrón de arquitectura por capas (api → services → repositories → models)
- Patrón de `visibility` (`private`/`unlisted`/`public`) ya usado en `CHARACTERS`

---

## 8. Pendientes de decisión antes de implementar

- [x] ¿`opening_scenario` reemplaza completamente `character.scenario`, o se combinan ambos en el prompt?  
        La decisión que tomamos fue, `opening_scenario` es el contexto inicial de la misión. Se mantiene separado del `scenario` propio del character porque responden preguntas distintas — uno es "¿en qué contexto vive este personaje normalmente?" (identidad fija), el otro es "¿qué situación específica estamos jugando ahora?" (variable, reutilizable entre distintos characters). Fusionarlos impediría reutilizar el mismo escenario con characters distintos.

- [x] ¿Se requiere UI para mostrar el objetivo de la misión de forma persistente durante el chat (como en el prototipo, con el panel "Objetivo Activo")?  
        La decisión que tomamos fue, sí, es necesario. Por lo que se implemento un panel "Objetivo Activo" en el chat.

- [x] Migración: nuevas tablas `SCENARIOS`, `SCENARIO_LOREBOOKS`, más columna `scenario_id` en `CHATS`, vía Alembic.  
        La decisión que tomamos fue, sí, es necesario. Por lo que se implemento un panel "Objetivo Activo" en el chat.

---

## 9. Lorebooks: Visibilidad y Vínculo con Characters

Para resolver el problema de escenarios públicos que incluyen lorebooks privados, y para dar soporte a que los propios characters vengan con su propio lore incrustado por defecto, se tomaron dos decisiones adicionales de diseño:

### A. Visibilidad en Lorebooks
La tabla `LOREBOOKS` recibirá una nueva columna `visibility` (`private`, `unlisted`, `public`), usando el mismo Enum que ya utilizan `CHARACTERS` y `SCENARIOS`. Esto permite a los creadores compartir sus mundos de forma independiente.

### B. Tabla `CHARACTER_LOREBOOKS`
Se creará una tabla pivote para vincular lorebooks permanentemente a un character, de forma que cada vez que se inicie un chat con ese character, su lore nativo se cargue automáticamente.

```mermaid
erDiagram
    CHARACTERS ||--o{ CHARACTER_LOREBOOKS : "1:N"
    LOREBOOKS ||--o{ CHARACTER_LOREBOOKS : "1:N"

    CHARACTER_LOREBOOKS {
        uuid id PK
        uuid character_id FK
        uuid lorebook_id FK
        datetime linked_at
    }
```

**Nuevos Endpoints para Character Lorebooks:**
- `GET /characters/{id}/lorebooks` — Listar lorebooks vinculados al character.
- `POST /characters/{id}/lorebooks` — Vincular un lorebook al character (solo autor).
- `DELETE /characters/{id}/lorebooks/{lorebookId}` — Desvincular un lorebook.

### C. Ajuste final en `create_chat`
La función de creación de chat consolidará ambas fuentes de lorebooks (los nativos del character y los circunstanciales del escenario):

```python
def create_chat(session, user_id, chat_in: ChatCreate) -> Chat:
    # ... instanciar Chat ...

    # 1. Copiar lorebooks propios del CHARACTER
    character_lorebooks = character_lorebook_repository.get_lorebooks_by_character(session, char.id)
    for cl in character_lorebooks:
        # Validación de duplicados necesaria aquí
        chat_repository.link_lorebook_to_chat(session, ChatLorebook(chat_id=new_chat.id, lorebook_id=cl.lorebook_id))

    # 2. Copiar lorebooks del SCENARIO
    if chat_in.scenario_id:
        scenario_lorebooks = scenario_lorebook_repository.get_lorebooks_by_scenario(session, chat_in.scenario_id)
        for sl in scenario_lorebooks:
            # Validación de duplicados necesaria aquí
            chat_repository.link_lorebook_to_chat(session, ChatLorebook(chat_id=new_chat.id, lorebook_id=sl.lorebook_id))

    # ... first_message ...
```
