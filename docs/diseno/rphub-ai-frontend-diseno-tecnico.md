# naevis.ai — Documento de Diseño Técnico (Frontend)

**Versión:** 1.0
**Fecha:** 31 de julio de 2026
**Alcance de esta etapa:** Cimientos + Módulo Auth + Guardián de rutas + Core Features (Characters catálogo + Chat con SSE)
**Complementa a:** `naevis-ai-diseno-tecnico.md` (documento de diseño del backend)

---

## 1. Stack tecnológico (Frontend)

| Capa | Tecnología | Justificación |
|---|---|---|
| Build tool | Vite | Estándar actual para SPAs React, HMR rápido |
| Framework | React + TypeScript | Tipado estático end-to-end junto con el backend |
| Estado de servidor | TanStack Query | Cache, invalidación y refetch de datos remotos (personas, characters, chats, mensajes) |
| Estado de sesión | Zustand | Store liviano fuera del árbol de React, accesible desde interceptores de Axios |
| Cliente HTTP | Axios | Soporte nativo de interceptors para el flujo de refresh token |
| Streaming de chat | `@microsoft/fetch-event-source` | SSE con headers custom (`Authorization: Bearer`), algo que `EventSource` nativo no soporta |
| Routing | React Router (v6+) | `<Outlet />` + `<Navigate />` para rutas protegidas |
| UI / Estilos | Tailwind CSS + shadcn/ui | Sistema de componentes accesibles sobre utilidades Tailwind |
| Formularios | React controlado (`useState`) | Validación manual básica, sin librería adicional (decisión minimalista) |
| Tipos API | `openapi-typescript` | Generación automática desde `/openapi.json`, sincronizada con los schemas reales del backend |

---

## 2. Identidad visual

Dirección definida para diferenciarse de un dashboard genérico, acorde a un producto de roleplay narrativo con IA:

- **Paleta:** fondo casi negro (`#12100E`), superficie (`#1C1815`), texto cálido (`#E8E1D3`), acento bronce/latón (`#8B6F47`), rojo óxido para estados de error/activo (`#C4472E`), verde salvia apagado para éxito/online (`#5C6E5A`).
- **Tipografía:** display serif con carácter (ej. Fraunces) para nombres de personajes y headers; sans limpia (ej. Inter) para cuerpo; monoespaciada (ej. JetBrains Mono) para metadata técnica (timestamps, modelo, temperatura).
- **Layout:** sidebar angosta de navegación + panel de chat protagonista; tarjetas de personaje tipo "ficha/carta" en vez de cards de e-commerce.
- **Firma:** los mensajes de chat no usan burbujas de mensajería — usan un layout tipo guión/manuscrito (nombre del hablante en versalitas mono a la izquierda, texto en serif), reforzando que es roleplay narrativo, no chat instantáneo.

---

## 3. Paso 1 — Cimientos: Tipos + Instancia Axios

### 3.1 Generación de tipos desde OpenAPI

```
FastAPI expone /openapi.json en vivo
         │
         ▼
openapi-typescript http://localhost:8000/openapi.json -o src/types/api.d.ts
(script npm: "gen:types", se corre manualmente cuando cambian los modelos del backend)
         │
         ▼
src/types/api.d.ts  →  tipo "paths" + "components.schemas"
```

**Precondición del backend:** los schemas Pydantic/SQLModel deben estar separados por operación con naming consistente (`{Entity}Create`, `{Entity}Update`, `{Entity}Read`), no un modelo único reusado. Esto es lo que permite generar alias legibles y sin ambigüedad.

### 3.2 Alias por dominio

```
src/types/
  ├── auth.ts        → LoginRequest, RegisterRequest, TokenResponse
  ├── user.ts         → UserRead, UserSettingsRead, UserSettingsUpdate
  ├── character.ts    → CharacterRead, CharacterCreate, CharacterUpdate
  ├── persona.ts      → PersonaRead, PersonaCreate, PersonaUpdate
  ├── chat.ts          → ChatRead, ChatCreate, ChatUpdate
  ├── message.ts       → MessageRead, MessageCreate
  ├── lorebook.ts      → LorebookRead, LorebookEntryRead, ...
  └── memory.ts        → MemoryRead, MemoryCreate, MemoryUpdate
```

Ejemplo de alias:
```ts
export type Character = components["schemas"]["CharacterRead"]
export type CharacterCreate = components["schemas"]["CharacterCreate"]
```

### 3.3 Instancia base de Axios

```ts
// src/lib/api/client.ts
baseURL: `${import.meta.env.VITE_API_URL}/api/v1`
withCredentials: true   // OBLIGATORIO: sin esto, la cookie httpOnly del refresh token
                         // nunca viaja al backend, y /auth/refresh falla en silencio
```

**Requisito correlativo en el backend (ya confirmado):** `CORSMiddleware` con `allow_credentials=True` y origin explícito (`http://localhost:5173`), nunca `*` — es requisito de la spec CORS para que las cookies crucen origen.

### 3.4 Variables de entorno

```
.env
VITE_API_URL=http://localhost:8000
```

---

## 4. Paso 2 — Módulo Auth

### 4.1 Zustand Auth Store

**Responsabilidad:** sostener el estado de sesión resultante. No dispara llamadas a la API — eso es responsabilidad de TanStack Query.

```ts
interface AuthState {
  accessToken: string | null
  user: UserRead | null
  status: 'idle' | 'loading' | 'authenticated' | 'unauthenticated'

  setAccessToken: (token: string | null) => void
  setUser: (user: UserRead | null) => void
  logout: () => void
}
```

El campo `status` existe específicamente para resolver el caso de recarga de página (F5): dado que el `accessToken` vive solo en memoria (nunca en `localStorage`, para minimizar superficie de ataque XSS), al recargar se pierde y hay que distinguir "todavía no sé si está logueado" (`'loading'`) de "confirmado no logueado" (`'unauthenticated'`). Sin ese estado intermedio, las rutas protegidas producirían un flash de redirect a `/login` en cada recarga.

### 4.2 Flujo de login (TanStack Query + Zustand)

```
1. POST /auth/login          → { access_token }   (refresh_token va en cookie httpOnly)
2. store.setAccessToken(access_token)
3. GET /users/me              → UserRead           (vía hook reutilizable useCurrentUser)
4. store.setUser(user)
5. store.status = 'authenticated'
```

`useCurrentUser` (wrapper de TanStack Query sobre `GET /users/me`) se diseña como hook reutilizable, no acoplado al login — se reutiliza también en el refresh silencioso al montar la app (§5) y en cualquier futura pantalla de "editar perfil".

### 4.3 Formularios Login / Register

Sin librería de formularios (decisión minimalista): componentes controlados con `useState` por campo, y validación manual antes de enviar (campos no vacíos, formato de email con regex simple, longitud mínima de password). Los errores de servidor (credenciales inválidas, email duplicado) se muestran a partir del estado de error de la mutation de TanStack Query.

### 4.4 Interceptores JWT de Axios

**Request interceptor:** agrega `Authorization: Bearer <token>` en cada request saliente, leyendo el token directo del store de Zustand (`useAuthStore.getState().accessToken`), sin pasar por contexto de React.

**Response interceptor — manejo de 401 con candado de concurrencia:**

Problema a resolver: varias requests pueden recibir 401 simultáneamente (ej. al abrir un chat: mensajes + memories + lorebooks se piden en paralelo). No se debe disparar un refresh por cada una — solo uno, y que el resto espere ese resultado.

```
refreshPromise: Promise<string> | null = null   // variable de módulo, el "candado"

interceptor de response, on error:
  si status === 401 Y !originalRequest._retry:
    originalRequest._retry = true   // evita loop infinito si el refresh
                                      // devuelve un token que igual sigue fallando

    si refreshPromise === null:
      refreshPromise = axios.post('/auth/refresh')
        .then(nuevoToken => {
          store.setAccessToken(nuevoToken)
          return nuevoToken
        })
        .catch(err => {
          store.logout()
          redirect a /login
          throw err
        })
        .finally(() => { refreshPromise = null })

    await refreshPromise
    reintentar originalRequest con el nuevo token

  si no es 401, o ya era un retry:
    rechazar normalmente (propagar el error)
```

Este mecanismo garantiza: un solo refresh en vuelo aunque fallen N requests a la vez, todas las requests en cola se reintentan automáticamente con el token nuevo, y un logout limpio si el refresh mismo falla (refresh token vencido o revocado).

**Nota sobre expiración de sesión (decisión de producto):** la sesión debe mantenerse activa indefinidamente mientras el usuario esté activo, sin requerir login manual salvo logout explícito. Esto requiere, del lado del backend, que cada `POST /auth/refresh` exitoso emita un refresh token nuevo reiniciando la ventana completa (sliding expiration) en vez de un límite absoluto desde el login original — a confirmar/ajustar en el backend.

---

## 5. Paso 3 — Guardián de Rutas

### 5.1 Resolución del estado de sesión al montar la app

Un `AuthProvider` (o efecto a nivel raíz en `App.tsx`) dispara **una sola vez**, antes de que el router entre en juego:

```
al montar:
  intentar refresh silencioso (la cookie httpOnly ya está disponible)
    éxito → GET /users/me → store.setUser() → status: 'authenticated'
    401   → status: 'unauthenticated'
```

### 5.2 `<ProtectedRoute />`

Componente de solo lectura de estado — no dispara efectos ni llamadas, esa responsabilidad ya fue resuelta por el `AuthProvider`:

```tsx
<ProtectedRoute>
  status === 'loading'          → spinner / skeleton
  status === 'unauthenticated'  → <Navigate to="/login" />
  status === 'authenticated'    → <Outlet />
</ProtectedRoute>
```

### 5.3 Estructura de rutas (React Router v6+)

```
<BrowserRouter>
  <Routes>
    <Route path="/login" element={<Login />} />
    <Route path="/register" element={<Register />} />

    <Route element={<ProtectedRoute />}>
      <Route path="/characters" element={<CharacterCatalog />} />
      <Route path="/chats/:chatId" element={<ChatView />} />
      {/* resto de rutas privadas */}
    </Route>
  </Routes>
</BrowserRouter>
```

---

## 6. Paso 4 — Core Features

### 6.1 Characters (catálogo)

Sin paginación ni scroll infinito (uso personal, volumen bajo):

```
GET /characters → useCharacters()   (TanStack Query, staleTime razonable)
  └── <CharacterGrid /> → <CharacterCard /> (una por personaje)
```

### 6.2 Chat con SSE

**Decisión de transporte:** `@microsoft/fetch-event-source` en vez de `EventSource` nativo, porque `EventSource` no soporta headers custom y la auth de la app depende de `Authorization: Bearer <token>` (no de cookies para el access token). Esto evita tener que exponer el token por query string.

```
1. Historial inicial:
   GET /chats/{chatId}/messages → useMessages(chatId)
   (TanStack Query, historial paginado ya existente en el backend)

2. Envío de mensaje nuevo:
   POST /chats/{chatId}/messages  vía fetchEventSource
     headers: { Authorization: `Bearer ${accessToken}` }
     onmessage(event) → concatenar chunks al mensaje del assistant en progreso
     onclose          → invalidar useMessages(chatId) para sincronizar con
                         lo persistido por el backend

3. Estado local del mensaje "en construcción":
   mientras llegan chunks, el mensaje del assistant no existe aún como fila
   persistida — se renderiza desde estado local (useState o Zustand del
   componente de chat: { streamingContent, isStreaming }), descartado al
   cerrar el stream en favor de la versión real traída por la invalidación.
```

### 6.3 Costura crítica: SSE no pasa por el interceptor de Axios

`fetch-event-source` es un canal de red independiente de la instancia de Axios — el interceptor candado del §4.4 **no protege este canal**. Dado el requisito de "sesión activa sin cortes perceptibles" (§4.4, nota de producto), esto no es opcional: sin manejo propio, un chat activo por más de la ventana del access token (15-30 min) se cortaría a mitad de una respuesta del bot, exactamente el peor momento posible.

**Estrategia elegida: refresh proactivo, no reactivo.**

Antes de abrir cada conexión `fetch-event-source` (es decir, antes de cada mensaje nuevo enviado por el usuario), se verifica si el access token está por vencer — decodificando el `exp` del JWT y comparándolo contra la hora actual con un margen de 1-2 minutos — y se refresca preventivamente si hace falta. Esto asegura que cada stream arranca con un token fresco y nunca expira a mitad de una respuesta larga, en vez de solo recuperarse después de un corte ya ocurrido.

---

## 7. Resumen del plano de implementación

```
[1. Cimientos]     openapi-typescript + Axios (withCredentials) + alias por dominio
[2. Módulo Auth]   Zustand (status/token/user) + TanStack Query mutations + interceptor candado
[3. Guardián]      AuthProvider resuelve status al montar + <ProtectedRoute /> vía <Outlet />
[4. Core Features] Characters sin paginar + Chat vía fetch-event-source con refresh proactivo
```

## 8. Decisiones pendientes de confirmar contra el backend real

- Naming exacto de schemas `Create`/`Update`/`Read` por entidad (asumido consistente `{Entity}{Operation}`).
- Que `POST /auth/login` devuelva únicamente `{ access_token }` sin datos de usuario embebidos (confirmado en esta conversación, a verificar contra Swagger).
- Que `POST /chats/{chatId}/messages` efectivamente responda como `text/event-stream`.
- Política de renovación del refresh token en `POST /auth/refresh` (sliding expiration vs. límite absoluto desde el login).
