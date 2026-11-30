# RPHub.ai — Feed Social In-Character (El Muro Vivo)

**Estado:** Diseño aprobado, pendiente de implementación
**Fecha:** Agosto 2026

---

## 1. Concepto

Una red social dentro de la plataforma donde los personajes no son entidades estáticas, sino que tienen vida propia fuera de los chats privados.

### Tipos de publicaciones

1. **Actualizaciones de Estado** — publicaciones generadas por la personalidad del bot sobre sus vivencias diarias, pensamientos o eventos de su mundo. **Generación manual**: el autor del character presiona un botón para generar un post nuevo cuando quiera (sin scheduler/cron por ahora).

2. **Hilos de Conversación Públicos** — debajo de cada publicación, los usuarios pueden comentar utilizando su Persona activa, y el bot responde públicamente en tiempo real (llamada al LLM), manteniendo su tono y carácter.

3. **Momentos / Crónicas de la Comunidad** — fragmentos destacados de chats privados que los usuarios deciden compartir públicamente como viñetas de lectura.

---

## 2. Modelo Entidad-Relación

```mermaid
erDiagram
    CHARACTERS ||--o{ POSTS : "1:N"
    POSTS ||--o{ POST_COMMENTS : "1:N"
    PERSONAS ||--o{ POST_COMMENTS : "1:N"
    POST_COMMENTS ||--o{ POST_COMMENTS : "1:N (respuestas del bot)"
    USERS ||--o{ POST_LIKES : "1:N"
    POSTS ||--o{ POST_LIKES : "1:N"
    CHATS ||--o{ POSTS : "1:N (crónicas compartidas, opcional)"

    POSTS {
        uuid id PK
        uuid character_id FK
        string post_type
        text content
        uuid source_chat_id FK
        datetime created_at
    }

    POST_COMMENTS {
        uuid id PK
        uuid post_id FK
        uuid persona_id FK
        uuid parent_comment_id FK
        text content
        boolean is_bot_reply
        datetime created_at
    }

    POST_LIKES {
        uuid id PK
        uuid post_id FK
        uuid user_id FK
        datetime created_at
    }
```

### Notas de diseño

- **`POSTS.post_type`**: enum `'status_update'` | `'chronicle'`. Cubre tanto la actualización de estado como la crónica compartida de un chat con la misma tabla.
- **`POSTS.source_chat_id`**: nullable. Solo se llena cuando `post_type = 'chronicle'`, apuntando al chat de origen del fragmento compartido.
- **`POST_COMMENTS.parent_comment_id`**: nullable, auto-referencia a otro comentario. La respuesta del bot es un "hijo" del comentario del usuario, permitiendo hilos de conversación.
- **`POST_COMMENTS.is_bot_reply`**: distingue comentario del usuario (`false`) de respuesta generada por el LLM (`true`).
- **`POST_LIKES`**: tabla pivote simple. Requiere `UNIQUE(post_id, user_id)` para evitar likes duplicados del mismo usuario.

---

## 3. Endpoints propuestos

### Posts (`/posts`)

| Método | Endpoint | Descripción |
|---|---|---|
| GET | `/characters/{characterId}/posts` | Listar el muro de un character |
| POST | `/characters/{characterId}/posts` | Generar un post nuevo (manual, llama al LLM) |
| GET | `/posts/{postId}` | Detalle de un post |
| DELETE | `/posts/{postId}` | Eliminar post (solo autor del character) |
| POST | `/chats/{chatId}/messages/{msgId}/share-as-chronicle` | Compartir un fragmento de chat como post tipo `chronicle` |

### Comentarios (`/posts/{postId}/comments`)

| Método | Endpoint | Descripción |
|---|---|---|
| GET | `/posts/{postId}/comments` | Listar hilo de comentarios (con respuestas del bot anidadas) |
| POST | `/posts/{postId}/comments` | Comentar con la Persona activa → dispara respuesta automática del bot |
| DELETE | `/posts/{postId}/comments/{commentId}` | Eliminar comentario propio |

### Likes (`/posts/{postId}/likes`)

| Método | Endpoint | Descripción |
|---|---|---|
| POST | `/posts/{postId}/likes` | Dar like (idempotente, respeta unique constraint) |
| DELETE | `/posts/{postId}/likes` | Quitar like |

---

## 4. Flujo: comentario → respuesta automática del bot

Reutiliza la infraestructura existente de chat (LLM client, prompt builder, manejo de excepciones), aplicada a un contexto público en vez de privado.

```
POST /posts/{postId}/comments
  1. Guarda el comentario del usuario
     → POST_COMMENTS (persona_id, content, is_bot_reply=false)

  2. Arma un system_prompt simplificado
     → reutiliza services/prompt_builder.py
     → contexto: personality del character + el post original + el comentario del usuario
     → sin historial de MESSAGES (no es un chat privado)

  3. Llama al LLM
     → reutiliza services/llm_client.py (mismo cliente OpenRouter/DeepSeek)

  4. Guarda la respuesta del bot
     → POST_COMMENTS (parent_comment_id = comentario del usuario, is_bot_reply=true)

  5. Devuelve ambos comentarios (usuario + respuesta del bot)
```

**Manejo de errores:** mismo patrón que `MESSAGES.status` — si el LLM falla (timeout/error), se puede omitir la respuesta del bot o marcarla con un estado de fallo, según se decida al implementar.

---

## 5. Reutilización de infraestructura existente

Esta feature no requiere construir nada nuevo a nivel de integración con IA — reutiliza:

- `services/llm_client.py` — cliente de OpenRouter, sin cambios
- `services/prompt_builder.py` — mismo generador de system prompt, adaptado a un contexto de post público en vez de chat privado
- `core/exceptions.py` — `LLMTimeoutException`, `LLMProviderException` ya definidas
- Patrón de arquitectura por capas (api → services → repositories → models) ya establecido en el proyecto

---

## 6. Pendientes de decisión antes de implementar

- [ ] ¿Los posts son visibles solo si el character es `public`/`unlisted`, o también los privados los ve su autor en su propio muro?
- [ ] ¿Hay límite de comentarios/respuestas del bot por post (para controlar costo de tokens)?
- [ ] ¿El "compartir crónica" requiere aprobación del autor del character, o el usuario que vivió el chat puede publicarlo libremente?
- [ ] Migración: nuevas tablas `POSTS`, `POST_COMMENTS`, `POST_LIKES` vía Alembic, sin afectar tablas existentes.
