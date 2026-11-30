# RPHub.ai — Documento de Diseño Técnico

**Versión:** 1.0
**Fecha:** 31 de julio de 2026
**Alcance:** Plataforma de roleplay con IA (tipo character.ai / janitorai), uso personal con posibilidad de escalar a producción.

---

## 1. Stack tecnológico

| Capa | Tecnología | Justificación |
|---|---|---|
| Backend | FastAPI + Uvicorn | Async nativo (necesario para llamadas a LLM sin bloquear), validación automática con Pydantic, streaming de respuestas, documentación automática (`/docs`) |
| Base de datos relacional | PostgreSQL | JSONB nativo, full-text search, gratis, estándar del ecosistema de apps de IA |
| Base de datos vectorial | ChromaDB | Búsqueda semántica para `MEMORIES` y `LOREBOOK_ENTRIES`, embeddings locales gratuitos |
| ORM | SQLModel o SQLAlchemy | Mapeo directo de tablas a modelos Python |
| LLM | API de Anthropic (Claude) | Generación de respuestas del character |
| Auth | JWT (access token) + Refresh Token | Estándar de producción actual, con revocación vía tabla `SESSIONS` |
| Password hashing | Argon2 (`argon2id`) | Recomendado por OWASP 2024+, más resistente que bcrypt |

---

## 2. Modelo Entidad-Relación (ERD)

```mermaid
erDiagram
    USERS ||--o{ PERSONAS : "1:N"
    USERS ||--o{ CHARACTERS : "1:N"
    USERS ||--o{ CHATS : "1:N"
    USERS ||--|| USER_SETTINGS : "1:1"
    USERS ||--o{ LOREBOOKS : "1:N"
    USERS ||--o{ SESSIONS : "1:N"

    PERSONAS ||--o{ CHATS : "1:N"
    CHARACTERS ||--o{ CHATS : "1:N"

    CHATS ||--o{ MESSAGES : "1:N"
    CHATS ||--o{ MEMORIES : "1:N"

    CHATS ||--o{ CHAT_LOREBOOKS : "1:N"
    LOREBOOKS ||--o{ CHAT_LOREBOOKS : "1:N"

    LOREBOOKS ||--o{ LOREBOOK_ENTRIES : "1:N"

    CHARACTERS ||--o{ CHARACTER_TAGS : "1:N"
    TAGS ||--o{ CHARACTER_TAGS : "1:N"

    USERS {
        uuid id PK
        string email UK
        string password_hash
        string username UK
        datetime created_at
        datetime updated_at
    }

    SESSIONS {
        uuid id PK
        uuid user_id FK
        string refresh_token UK
        string device_info
        datetime expires_at
        datetime created_at
        boolean is_revoked
    }

    USER_SETTINGS {
        uuid id PK
        uuid user_id FK
        string theme
        string language
        boolean nsfw_enabled
        boolean notifications_enabled
        datetime updated_at
    }

    PERSONAS {
        uuid id PK
        uuid user_id FK
        string name
        text description
        string avatar_url
        datetime created_at
        datetime updated_at
    }

    CHARACTERS {
        uuid id PK
        uuid user_id FK
        string name
        string avatar_url
        text description
        text personality
        text scenario
        text first_message
        text example_dialogue
        string visibility
        datetime created_at
        datetime updated_at
    }

    TAGS {
        uuid id PK
        string name UK
    }

    CHARACTER_TAGS {
        uuid character_id FK
        uuid tag_id FK
    }

    LOREBOOKS {
        uuid id PK
        uuid user_id FK
        string name
        text description
        datetime created_at
        datetime updated_at
    }

    LOREBOOK_ENTRIES {
        uuid id PK
        uuid lorebook_id FK
        integer priority
        string chroma_id
        datetime created_at
        datetime updated_at
    }

    CHATS {
        uuid id PK
        uuid user_id FK
        uuid persona_id FK
        uuid character_id FK
        string model
        float temperature
        boolean is_archived
        datetime created_at
        datetime updated_at
    }

    CHAT_LOREBOOKS {
        uuid id PK
        uuid chat_id FK
        uuid lorebook_id FK
        boolean is_active
        datetime linked_at
    }

    MESSAGES {
        uuid id PK
        uuid chat_id FK
        string role
        text content
        string status
        boolean is_initial
        integer position
        boolean is_edited
        datetime created_at
    }

    MEMORIES {
        uuid id PK
        uuid chat_id FK
        integer importance_level
        string chroma_id
        datetime created_at
        datetime updated_at
    }
```

### Notas sobre atributos clave

- **`CHARACTERS.visibility`**: `'private'` (solo autor) | `'unlisted'` (solo por link directo) | `'public'` (aparece en catálogo). Editar/eliminar siempre restringido al autor (`user_id`), sin importar la visibilidad.
- **`MESSAGES.status`**: `'completed'` | `'failed'` | `'pending'`. Si la llamada al LLM falla, se guarda una fila `role='assistant'`, `status='failed'`, `content=null`, permitiendo reintento sin duplicar el mensaje del usuario.
- **`MESSAGES.is_initial`**: el primer mensaje del chat (`first_message` del character) nunca puede eliminarse — se bloquea a nivel de endpoint.
- **`MEMORIES.chroma_id` / `LOREBOOK_ENTRIES.chroma_id`**: apuntan al documento correspondiente en ChromaDB. El contenido textual y su embedding **no viven en PostgreSQL**, solo los metadatos relacionales.

---

## 3. Arquitectura híbrida PostgreSQL + ChromaDB

**Regla de diseño:** PostgreSQL almacena todo lo que requiere integridad referencial, filtros exactos y relaciones (FKs, timestamps, pertenencia). ChromaDB almacena el texto y su embedding, para búsqueda por similitud semántica.

### Colección `memories` (ChromaDB)

```python
{
  "id": chroma_id,                # == MEMORIES.chroma_id en Postgres
  "document": "texto de la memoria",
  "metadata": {
    "chat_id": "...",
    "importance_level": 3
  }
}
```

### Colección `lorebook_entries` (ChromaDB)

```python
{
  "id": chroma_id,                # == LOREBOOK_ENTRIES.chroma_id en Postgres
  "document": "texto de la entrada de lore",
  "metadata": {
    "lorebook_id": "...",
    "priority": 2
  }
}
```

### Flujo de consulta semántica

En cada mensaje nuevo del chat, se convierte el mensaje del usuario en embedding y se consulta ChromaDB filtrando por el `chat_id` o `lorebook_id` correspondiente:

```python
results = chroma_client.get_collection("memories").query(
    query_texts=[mensaje_del_usuario],
    n_results=3,
    where={"chat_id": chat_id}
)
```

Esto reemplaza la lógica de coincidencia exacta de keywords — ya no se requiere el campo `keywords` en `LOREBOOK_ENTRIES`, la búsqueda es por significado.

**Motor de embeddings:** local, integrado en ChromaDB (`all-MiniLM-L6-v2` por defecto), sin costo por uso.

---

## 4. Estándar de lenguaje del character (Prompt Engineering)

### 4.1 Placeholders (macros)

| Macro | Se reemplaza por |
|---|---|
| `{{char}}` | `CHARACTERS.name` |
| `{{user}}` | `PERSONAS.name` (o `"User"` si no hay persona activa) |

Se escriben literalmente en los campos de texto del character. El backend los resuelve en tiempo de ejecución — **nunca se guardan ya resueltos en la base de datos.**

### 4.2 Campos que definen al character

| Campo (`CHARACTERS`) | Contenido |
|---|---|
| `description` | Quién es `{{char}}`: apariencia, trasfondo, rol |
| `personality` | Rasgos de carácter |
| `scenario` | Contexto/situación inicial de la conversación |
| `first_message` | Saludo inicial de `{{char}}` |
| `example_dialogue` | Ejemplos de diálogo, formateados `{{char}}: ...` / `{{user}}: ...` |

### 4.3 Prompt builder (pseudocódigo)

```javascript
function buildSystemPrompt(character, persona, activeLorebookEntries) {
  const resolve = (text) =>
    text?.replaceAll("{{char}}", character.name)
        ?.replaceAll("{{user}}", persona?.name ?? "User") ?? "";

  let systemPrompt = `You are ${character.name}. Stay fully in character.\n\n`;
  systemPrompt += `## Description\n${resolve(character.description)}\n\n`;
  systemPrompt += `## Personality\n${resolve(character.personality)}\n\n`;
  systemPrompt += `## Scenario\n${resolve(character.scenario)}\n\n`;
  systemPrompt += `## Example Dialogue\n${resolve(character.example_dialogue)}\n\n`;

  if (persona?.description) {
    systemPrompt += `## About ${persona.name}\n${resolve(persona.description)}\n\n`;
  }

  if (activeLorebookEntries.length > 0) {
    systemPrompt += `## World Info\n`;
    activeLorebookEntries
      .sort((a, b) => b.priority - a.priority)
      .forEach(entry => systemPrompt += `${resolve(entry.content)}\n`);
  }

  systemPrompt += `\n## Rules\n- Never speak or act as ${persona?.name ?? "User"}.\n`;
  return systemPrompt;
}
```

Este `system` se envía junto al historial completo de `MESSAGES` (ordenado por `position`, con `role` user/assistant) a la API de Anthropic.

---

## 5. Especificación de Endpoints — API REST v1

Base: `/api/v1`

### 5.1 Autenticación y Sesiones (`/auth`)

| Método | Endpoint | Descripción |
|---|---|---|
| POST | `/auth/register` | Registro de usuario (password hasheado con Argon2) |
| POST | `/auth/login` | Verifica credenciales, crea fila en `SESSIONS`, devuelve access_token + refresh_token (cookie httpOnly) |
| POST | `/auth/refresh` | Valida refresh_token contra `SESSIONS`, emite nuevo access_token |
| POST | `/auth/logout` | Marca la sesión actual como `is_revoked=true` |
| GET | `/auth/sessions` | Lista sesiones activas del usuario |
| DELETE | `/auth/sessions` | Revoca todas las sesiones del usuario |
| DELETE | `/auth/sessions/{sessionId}` | Revoca una sesión específica |
| GET | `/users/me` | Perfil del usuario autenticado |

### 5.2 Preferencias del Usuario (`/users/me/settings`)

| Método | Endpoint | Descripción |
|---|---|---|
| GET | `/users/me/settings` | Consultar preferencias (tema, idioma, NSFW) |
| PATCH | `/users/me/settings` | Actualizar parcialmente preferencias globales |

### 5.3 Personas (`/personas`)

| Método | Endpoint | Descripción |
|---|---|---|
| GET | `/personas` | Listar personas del usuario autenticado |
| POST | `/personas` | Crear una nueva persona |
| GET | `/personas/{id}` | Obtener detalle de una persona |
| PATCH | `/personas/{id}` | Editar datos de la persona |
| DELETE | `/personas/{id}` | Eliminar una persona |
| POST | `/personas/{id}/avatar` | Subir/editar foto de perfil (multipart) |

### 5.4 Characters (`/characters`)

| Método | Endpoint | Descripción |
|---|---|---|
| GET | `/characters` | Listar catálogo de personajes (según `visibility`) |
| POST | `/characters` | Crear personaje (incluye `tag_ids`) |
| GET | `/characters/{id}` | Obtener detalle completo del personaje |
| PATCH | `/characters/{id}` | Editar personaje (solo autor) |
| DELETE | `/characters/{id}` | Eliminar personaje (solo autor) |
| POST | `/characters/{id}/avatar` | Subir/editar foto del personaje (multipart) |
| GET | `/tags` | Listar tags existentes (autocompletado) |

**Regla de negocio:** editar/eliminar solo si `user_id == current_user.id`. Usar en un chat permitido si `visibility != 'private'` o si es el autor.

### 5.5 Lorebooks y Entradas (`/lorebooks`)

| Método | Endpoint | Descripción |
|---|---|---|
| GET | `/lorebooks` | Listar Lorebooks del usuario |
| POST | `/lorebooks` | Crear un nuevo Lorebook contenedor |
| GET | `/lorebooks/{id}/entries` | Listar entradas de un Lorebook |
| POST | `/lorebooks/{id}/entries` | Crear entrada (texto + prioridad → embedding en ChromaDB) |
| PATCH | `/lorebooks/{id}/entries/{entryId}` | Editar contenido o prioridad de la entrada |
| DELETE | `/lorebooks/{id}/entries/{entryId}` | Eliminar una entrada (Postgres + ChromaDB) |

### 5.6 Chats y Sesiones de Conversación (`/chats`)

| Método | Endpoint | Descripción |
|---|---|---|
| GET | `/chats` | Listar chats del usuario (`?archived=true`) |
| POST | `/chats` | Iniciar sesión y generar mensaje inicial |
| GET | `/chats/{id}` | Obtener metadatos y estado del chat |
| PATCH | `/chats/{id}` | Modificar parámetros IA (`temperature`, `model`) |
| PATCH | `/chats/{id}/archive` | Archivar o desarchivar conversación |
| DELETE | `/chats/{id}` | Eliminar sesión de chat completa |

### 5.7 Lorebooks Asignados al Chat (`/chats/{chatId}/lorebooks`)

| Método | Endpoint | Descripción |
|---|---|---|
| GET | `/chats/{chatId}/lorebooks` | Listar Lorebooks activos en la sesión |
| POST | `/chats/{chatId}/lorebooks` | Vincular un Lorebook al chat |
| PATCH | `/chats/{chatId}/lorebooks/{lbId}` | Conmutar estado de activación (`is_active`) |
| DELETE | `/chats/{chatId}/lorebooks/{lbId}` | Desvincular Lorebook de la conversación |

### 5.8 Mensajes (`/chats/{chatId}/messages`)

| Método | Endpoint | Descripción |
|---|---|---|
| GET | `/chats/{chatId}/messages` | Obtener historial paginado de mensajes |
| POST | `/chats/{chatId}/messages` | Enviar mensaje y recibir respuesta del bot |
| PATCH | `/chats/{chatId}/messages/{msgId}` | Editar contenido de un mensaje existente |
| DELETE | `/chats/{chatId}/messages/{msgId}` | Borrar mensaje (bloqueado si `is_initial`) |
| POST | `/chats/{chatId}/messages/{msgId}/rewind` | Rebobinar chat desde este punto (borrado físico de posteriores) |
| POST | `/chats/{chatId}/messages/{msgId}/retry` | Reintenta respuesta del LLM para un mensaje `status='failed'` |

### 5.9 Memorias del Chat (`/chats/{chatId}/memories`)

| Método | Endpoint | Descripción |
|---|---|---|
| GET | `/chats/{chatId}/memories` | Listar hechos memorizados (consulta híbrida Postgres + ChromaDB) |
| POST | `/chats/{chatId}/memories` | Inyectar manualmente un hecho memorable (texto → embedding en ChromaDB) |
| PATCH | `/chats/{chatId}/memories/{memId}` | Editar texto o nivel de importancia |
| DELETE | `/chats/{chatId}/memories/{memId}` | Eliminar una memoria específica (Postgres + ChromaDB) |
| DELETE | `/chats/{chatId}/memories` | Purgar todas las memorias de la sesión |

---

## 6. Autenticación — Flujo detallado

```
1. POST /auth/register  → guarda user con password hasheado (Argon2)
2. POST /auth/login     → verifica password, crea fila en SESSIONS, devuelve:
                            - access_token (JWT, 15-30 min) en el body
                            - refresh_token en cookie httpOnly (7-30 días)
3. Cada request protegido → header "Authorization: Bearer <access_token>"
                            → FastAPI valida el JWT vía Depends()
4. Cuando access_token expira → POST /auth/refresh (usa la cookie)
                                → valida contra SESSIONS (is_revoked=false, expires_at > now())
                                → emite nuevo access_token
5. POST /auth/logout     → marca esa sesión como is_revoked=true
```

**Diseño elegido:** múltiples sesiones activas por usuario (multi-dispositivo), soportando escalabilidad a producción sin rediseño.

---

## 7. Middlewares

| # | Middleware | Propósito |
|---|---|---|
| 1 | `CORSMiddleware` | Permite que el frontend (React/Vue en otro puerto) consuma la API |
| 2 | Logging Middleware (custom) | Registra método, ruta, status code y tiempo de respuesta por request |
| 3 | Request ID Middleware (custom) | ID único por request para trazabilidad en logs y respuestas de error |

**Nota:** la validación de JWT **no** va en middleware — se implementa vía `Depends()` a nivel de endpoint, para poder excluir rutas públicas (`/auth/login`, `/auth/register`, `/docs`).

---

## 8. Manejo de Excepciones

### Patrón de diseño

```
1. Excepción base: AppException(status_code, code, message)
2. Cada excepción custom hereda de AppException
3. En cualquier endpoint: raise CharacterNotFoundException()
4. Un exception_handler global captura AppException
   → construye JSON de error consistente
   → evita try/except repetido en cada endpoint
```

### Formato estándar de respuesta de error

```json
{
  "error": {
    "code": "CHARACTER_NOT_FOUND",
    "message": "El personaje solicitado no existe.",
    "status": 404
  }
}
```

### Excepciones definidas

**Autenticación/Autorización**
- `InvalidCredentialsException` (401)
- `TokenExpiredException` (401)
- `InvalidRefreshTokenException` (401)
- `ForbiddenException` (403)

**Recursos no encontrados (404)**
- `UserNotFoundException`
- `CharacterNotFoundException`
- `ChatNotFoundException`
- `PersonaNotFoundException`
- `LorebookNotFoundException`
- `MessageNotFoundException`

**Lógica de negocio**
- `CannotDeleteInitialMessageException` (400)
- `LLMTimeoutException` (504)
- `LLMProviderException` (502)

**Validación**
- Manejada automáticamente por FastAPI/Pydantic (`RequestValidationError` → 422), formateada al mismo estándar JSON.

---

## 9. Roadmap de implementación sugerido

1. Modelos SQLModel/SQLAlchemy (mapeo de este ERD)
2. Conexión a PostgreSQL + configuración de ChromaDB
3. Middlewares base (CORS, logging, exception handler)
4. Auth: register / login / refresh / logout
5. CRUD de Characters y Personas
6. CRUD de Chats y Messages (incluyendo integración con Anthropic API)
7. Lorebooks + Lorebook Entries (con ChromaDB)
8. Memories (con ChromaDB)
9. Endpoints de sesiones múltiples y revocación
