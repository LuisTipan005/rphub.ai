# 🎭 RPHub.ai

[![Documentation](https://img.shields.io/badge/Docs-Obsidian-purple?logo=obsidian)](https://obsidian.md)
[![Markdown](https://img.shields.io/badge/Format-GFM-blue?logo=markdown)](https://github.com/github/markup)

> Plataforma de roleplay con personajes de IA: chats con streaming, lorebooks, memorias semánticas, escenarios con objetivos y un feed social de personajes.

**Stack:** FastAPI + SQLModel + PostgreSQL + ChromaDB (backend) · React 19 + Vite + TypeScript (frontend) · LLMs vía [OpenRouter](https://openrouter.ai).

---

## 🚀 Cómo ejecutar en local

### Requisitos

- **Python 3.12 o superior.** El proyecto está probado con 3.14.
- **Node.js 20.19+ o 22.12+.** Es lo que exige Vite 8.
- **PostgreSQL**, con una base de datos vacía.
- Una **API key de OpenRouter**.

### 1. Base de datos

Crea una base vacía en PostgreSQL:

```sh
createdb rphub
```

### 2. Backend

```sh
cd backend
python -m venv .venv
# Windows:      .venv\Scripts\activate
# Linux/macOS:  source .venv/bin/activate
pip install -r requirements.txt

cp .env.example .env          # edítalo con tus valores (ver la sección Configuración)
python -m alembic upgrade head
python seed_tags.py           # opcional: carga las etiquetas iniciales
uvicorn app.main:app --reload
```

La API queda en <http://localhost:8000> y su documentación interactiva en <http://localhost:8000/docs>.

> La primera vez que envíes un mensaje, ChromaDB descarga el modelo de embeddings (unos 80 MB). Esa primera respuesta tarda más de lo normal.

### 3. Frontend

En otra terminal:

```sh
cd frontend
npm install
cp .env.example .env          # VITE_API_URL=http://localhost:8000
npm run dev
```

Abre <http://localhost:5173>.

Para abrir la aplicación también desde un teléfono en la misma red, ejecuta
`npm run dev:lan` en lugar de `npm run dev` y abre `http://<IP-de-tu-laptop>:5173`
en el teléfono. La misma instancia responde en localhost. El proxy de Vite envía
las solicitudes a la API local del puerto 8000.

Otros comandos útiles del frontend:

- `npm run build`: comprueba los tipos y genera la build de producción.
- `npm run lint`: ejecuta oxlint.
- `npm run gen:types`: regenera `src/types/api.d.ts` a partir del OpenAPI del backend. El backend tiene que estar corriendo.

---

## 🧪 Tests

Los tests del backend usan SQLite en un archivo temporal, con las claves foráneas activadas como en PostgreSQL, y sustituyen el LLM y ChromaDB por versiones falsas. No necesitan PostgreSQL, ni el `.env`, ni conexión a internet.

```sh
cd backend
pip install -r requirements-dev.txt
python -m pytest
```

Para ejecutar los mismos tests sobre PostgreSQL, apunta `TEST_DATABASE_URL` a una base **desechable**, porque los tests borran y recrean todas sus tablas. El CI lo hace en cada push, con el servidor en una zona horaria distinta de UTC:

```sh
TEST_DATABASE_URL=postgresql://usuario:contraseña@localhost:5432/rphub_tests python -m pytest
```

Qué cubren:

- [`test_auth.py`](backend/tests/test_auth.py): registro, login, refresh, logout y revocación de sesiones. Un token deja de valer en cuanto se revoca su sesión.
- [`test_refresh_rotation.py`](backend/tests/test_refresh_rotation.py): la base guarda solo el hash del refresh token, que cambia en cada refresh. Dos refrescos simultáneos no expulsan al usuario, y reutilizar un token ya rotado revoca la sesión.
- [`test_chat_deletion.py`](backend/tests/test_chat_deletion.py): al borrar un chat también se borran sus memorias de ChromaDB.
- [`test_pagination.py`](backend/tests/test_pagination.py): los listados de personajes, chats y lorebooks se paginan (50 por defecto, 100 como máximo), con orden estable y sin solapes. Cubre la búsqueda de personajes en el servidor, los filtros de chats y que el número de consultas SQL no crezca con el tamaño de la página.
- [`test_posts_access.py`](backend/tests/test_posts_access.py): los posts de personajes privados son invisibles para los demás, y un comentario anónimo solo lo borra el autor del personaje.
- [`test_upload_cleanup.py`](backend/tests/test_upload_cleanup.py): los avatares reemplazados o de entidades borradas se eliminan del disco. Nunca se borra la foto de otro usuario, ni un archivo fuera de su carpeta.
- [`test_catalog_filters.py`](backend/tests/test_catalog_filters.py): filtro del catálogo por etiqueta y pestañas de Lorebooks (Todos, Vinculados, Globales). Las entradas de un lorebook público se pueden leer, pero solo su dueño las edita.
- [`test_missions.py`](backend/tests/test_missions.py): las misiones son un modo aparte. Una partida empieza con la apertura de la misión, toma del personaje solo nombre y personalidad (más la persona del jugador), se retoma si ya está en curso y no aparece entre los chats normales ni en el feed. Al terminarla queda en solo lectura. Borrar una misión borra sus partidas. Cada partida se abre en su pantalla (`/missions/runs/:chatId`, con `GET /api/missions/runs/{id}`), sigue abierta aunque el autor haga privada la misión y su persona no se puede cambiar. La prueba del navegador `frontend/e2e/missions.spec.ts` recorre el flujo completo.
- [`test_datetimes.py`](backend/tests/test_datetimes.py): las fechas son `timestamptz` y siempre salen en UTC con zona, también en SQLite. Antes, con columnas sin zona, PostgreSQL las guardaba en la hora local del servidor y se leían con 5 horas de error en Ecuador.
- [`test_feed.py`](backend/tests/test_feed.py): `GET /api/posts/feed` devuelve las publicaciones de todos los personajes en una sola petición, paginadas, con su personaje y los contadores. Cubre privacidad (privados y no listados), bloqueos, `mine` y que el número de consultas SQL no crezca con los posts.
- [`test_cascade_deletion.py`](backend/tests/test_cascade_deletion.py): borrar un personaje borra sus chats, incluidos los de otros usuarios, con sus mensajes y memorias, y también sus posts, comentarios y likes. Conserva los lorebooks y las etiquetas. Borrar una persona borra sus chats y deja sus comentarios como anónimos.
- [`test_access_control.py`](backend/tests/test_access_control.py): un usuario no puede leer variantes de mensajes ajenos. Comprueba la regla de los lorebooks (propio o no privado) al vincularlos a personajes, chats y escenarios, y que un lorebook que pasa a privado deja de llegar al prompt.
- [`test_lorebook_visibility.py`](backend/tests/test_lorebook_visibility.py): publicar y despublicar lorebooks. Solo el dueño puede cambiar la visibilidad. Los públicos de otros usuarios aparecen en el listado, y los privados y ocultos no.
- [`test_rate_limit.py`](backend/tests/test_rate_limit.py): límites de login y registro por IP, y límite del LLM por usuario, compartido entre mensajes, swipe, posts y comentarios. Comprueba también el `429` con `Retry-After`.
- [`test_streaming.py`](backend/tests/test_streaming.py): envío y swipe por SSE, errores del LLM y desconexión del cliente. Verifica que no se retiene ninguna conexión a la base de datos mientras responde el LLM.
- [`test_security_unit.py`](backend/tests/test_security_unit.py): hashing con Argon2, JWT y relaciones del ORM.

---

### Tests del frontend

Tests unitarios y de componentes con [Vitest](https://vitest.dev) y Testing Library, en jsdom. No necesitan el backend: las peticiones se simulan.

```sh
cd frontend
npm test              # una pasada
npm run test:watch    # se repiten al guardar
```

Qué cubren:

- [`client.test.ts`](frontend/src/lib/api/client.test.ts): renovación de sesión ante un 401 o un 403. Varias peticiones a la vez comparten una sola renovación, algo imprescindible con la rotación del refresh token. Si la renovación falla, se cierra la sesión, y nunca entra en bucle.
- [`StreamingMessageBubble.test.tsx`](frontend/src/components/StreamingMessageBubble.test.tsx): fragmentos del stream, `429`, fallo del modelo a mitad de respuesta, corte de conexión y cancelación al salir del chat.
- [`streamErrors.test.ts`](frontend/src/lib/api/streamErrors.test.ts): qué mensaje ve el usuario en cada error del stream. Nunca se muestran detalles técnicos.
- [`Login.test.tsx`](frontend/src/pages/Login.test.tsx): inicio de sesión y registro, credenciales incorrectas, `429`, correo ya registrado y botón desactivado mientras espera.
- [`usePaginatedList.test.tsx`](frontend/src/hooks/usePaginatedList.test.tsx): "Cargar más", fin de la lista y duplicados entre páginas.
- [`deletionConfirm.test.ts`](frontend/src/lib/deletionConfirm.test.ts): el aviso de qué se borra en cascada al eliminar un personaje o una persona.

### Prueba de navegador

El job de navegador de GitHub Actions ejecuta Playwright en Chromium contra la
compilación de producción, FastAPI y una base PostgreSQL temporal. La prueba
verifica un fragmento visible antes de finalizar el SSE y compara la respuesta
persistida tras reabrir y recargar el chat. El LLM y ChromaDB se simulan.

Para repetirla en local, instala las dependencias del backend y aplica Alembic
sobre una base PostgreSQL de prueba. Exporta su URL como `E2E_DATABASE_URL` y
establece `VITE_API_URL=http://localhost:58000` antes de compilar. Desde `frontend/`:

```sh
npm ci
npm run build
npx playwright install chromium
npm run test:e2e
```

Activa el entorno virtual del backend antes de ejecutar la prueba o indica su
intérprete con `E2E_PYTHON`. Playwright inicia los servicios en los puertos 55173 y 58000.

---

## ⚙️ Configuración

Todas las variables del backend están en [`backend/.env.example`](backend/.env.example).

| Variable | Obligatoria | Descripción |
| :--- | :---: | :--- |
| `DATABASE_URL` | ✅ | Conexión a PostgreSQL, por ejemplo `postgresql://user:pass@localhost:5432/rphub`. |
| `JWT_SECRET_KEY` | ✅ | Clave larga y aleatoria. Genera una con `python -c "import secrets; print(secrets.token_urlsafe(64))"`. |
| `OPENROUTER_API_KEY` | ✅ | API key de OpenRouter. |
| `SUPPORT_ADMIN_USER_IDS` | | UUID de las cuentas autorizadas para revisar reportes, separados por comas. Cada cuenta puede consultar su propio UUID en `GET /api/users/me`. |
| `CORS_ALLOWED_ORIGINS` | | Orígenes del frontend separados por comas. Vacía por defecto. |
| `REFRESH_COOKIE_SECURE` | | `true` por defecto. |
| `RATE_LIMIT_ENABLED` | | `true` por defecto. Ver la sección "Límites de peticiones". |
| `LOGIN_RATE_LIMIT_PER_MINUTE` | | `5` por defecto. Por IP. |
| `REGISTER_RATE_LIMIT_PER_HOUR` | | `5` por defecto. Por IP. |
| `LLM_RATE_LIMIT_PER_MINUTE` | | `20` por defecto. Por usuario. |
| `LLM_RATE_LIMIT_PER_DAY` | | `500` por defecto. Por usuario. |
| `SQL_ECHO` | | `false` por defecto. |
| `LLM_DEBUG_LOG` | | `false` por defecto. |

### Cookie de sesión y CORS

- `REFRESH_COOKIE_SECURE` es `true` por defecto. Usa `false` solo para desarrollo local por HTTP.
- `CORS_ALLOWED_ORIGINS` es una lista de orígenes del frontend separados por comas, con esquema y puerto cuando corresponda. Si queda vacía, ningún origen externo queda autorizado mediante CORS. Escribe los orígenes explícitamente y sin barra final. El valor `*` no está permitido.

La sesión se renueva con un refresh token guardado en esa cookie HttpOnly:

- **En la base solo se guarda su hash SHA-256.** Una copia filtrada de la base no permite suplantar sesiones.
- **Cambia en cada renovación (rotación).** Si llega un token ya sustituido, alguien lo copió: se revoca esa sesión y el usuario tiene que volver a iniciar sesión. Hay un margen de 30 segundos para que dos pestañas o peticiones que renuevan a la vez no se confundan con un robo.

La cookie usa `SameSite=Lax`. Hospeda el frontend y la API en el mismo sitio para que el navegador envíe la cookie en las peticiones de renovación. Con `npm run dev`, Vite encamina `/api` y `/uploads` a `VITE_API_URL`, así que el navegador usa el mismo origen para la página, las consultas y la cookie. Para compilaciones de producción, configura `VITE_API_URL` y usa HTTPS.

### Límites de peticiones

Cuando se supera un límite, la API responde `429` con la cabecera `Retry-After`. El frontend muestra el mensaje al usuario.

- **Login y registro:** se cuentan por IP, para frenar ataques de fuerza bruta y la creación masiva de cuentas.
- **LLM:** se cuenta por usuario. Enviar mensajes, hacer swipe, generar posts y responder comentarios comparten el mismo límite, porque cada llamada gasta saldo de OpenRouter.

Los contadores viven en la memoria del proceso. Con varios workers de uvicorn, cada uno lleva su propia cuenta; para escalar, habría que moverlos a Redis. Detrás de un proxy, arranca uvicorn con `--proxy-headers` para que vea la IP real del cliente.

### Depuración

Actívalas solo en local, nunca en producción.

- `SQL_ECHO=true` imprime en consola cada consulta SQL que ejecuta SQLAlchemy.
- `LLM_DEBUG_LOG=true` guarda el texto completo de cada respuesta del modelo en `backend/debug_llm_raw_output.txt`. Ese archivo contiene conversaciones de los usuarios y está excluido de git.

---

### Generación de chat en segundo plano

Cada usuario puede tener una respuesta de chat en curso. `CHAT_MAX_ACTIVE_GENERATIONS`
establece el límite compartido por todos los procesos que usen la misma base PostgreSQL
(8 por defecto). Usa el mismo valor en todos los procesos. Si se alcanza un cupo, el
chat conserva el borrador y el servidor devuelve un error temporal.

Cambiar de chat o cerrar la pestaña desconecta el SSE, pero la generación continúa.
Cada fragmento recibido se guarda en PostgreSQL antes de enviarse al navegador. Si el
proceso se detiene, al consultar el chat se marca la generación como interrumpida
cuando su último latido supera los 45 segundos. **Reintentar respuesta** genera una
variante del mismo mensaje. El servidor no vuelve a enviar el mensaje del usuario ni
reinicia generaciones interrumpidas automáticamente.

### Lorebooks

El editor guarda la foto y todas las entradas en una sola operación. Las entradas
habilitadas son permanentes o se activan por palabras y frases completas, sin
distinguir mayúsculas ni tildes. La profundidad indica cuántos mensajes del usuario
se consultan, incluido el actual, y empieza en 3.

La vista previa usa las entradas que estás editando. En el chat, los lorebooks
vinculados y activos comparten un límite de 6000 caracteres de contexto. Primero
se consideran las entradas permanentes y luego las coincidencias, ordenadas por
prioridad dentro de cada grupo.

El desplegable **Contexto del lorebook** conserva el registro de cada variante.
Las entradas de versiones anteriores conservan su contenido. Las que quedaron sin
claves muestran un aviso en el editor para elegir claves o marcarlas como permanentes.

## 🗄️ Migraciones

El historial de migraciones vive en `backend/alembic/versions`. Ejecuta los comandos desde `backend/`, que es donde está `alembic.ini`. La URL de la base se lee de `backend/.env`.

```sh
cd backend
python -m alembic upgrade head                           # aplicar migraciones
python -m alembic revision --autogenerate -m "mensaje"   # crear una migración nueva
python -m alembic check                                  # comprobar que los modelos y la BD coinciden
```

---

## 📌 Documentación técnica

| Sección | Descripción | Enlace directo |
| :--- | :--- | :--- |
| **01. Visión General** | Introducción, objetivos del proyecto y casos de uso | [Leer Overview](docs/01-overview.md) |
| **02. Arquitectura** | Stack tecnológico, componentes y flujo de datos | [Ver Arquitectura](docs/02-architecture.md) |
| **03. API Reference** | Contratos de endpoints, autenticación y payloads | [Ver Endpoints](docs/03-api-reference.md) |
| **04. Modelos & Prompts** | Lógica de prompts, contexto de memoria y parámetros | [Ver Configuración](docs/04-prompts-and-models.md) |
| **Diseño** | Documentos de diseño escritos durante el desarrollo | [Ver índice](docs/README.md#documentos-de-diseño) |

## 🛠️ Arquitectura General

```mermaid
flowchart TD
    User([Cliente / Frontend]) -->|HTTP / SSE| Gateway[API FastAPI]
    Gateway --> Auth[Módulo de Autenticación]
    Gateway --> Engine[Motor de Orquestación LLM]
    Engine --> DB[(PostgreSQL)]
    Engine --> Vectors[(ChromaDB: lorebooks y memorias)]
    Engine --> Provider[OpenRouter]
```

> [!TIP]
> Puedes abrir este repositorio como una bóveda de **Obsidian**. El grafo de estructura no está en git. Para generarlo, ejecuta `python generate_obsidian_graph.py`; se crea en `Obsidian_Structure_Graph/`.
