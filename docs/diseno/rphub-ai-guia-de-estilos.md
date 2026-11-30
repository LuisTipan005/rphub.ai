# naevis.ai — Guía de Estilos (Tailwind + shadcn/ui)

**Versión:** 1.0
**Fecha:** 31 de julio de 2026
**Propósito:** valores y clases concretas para aplicar sobre los componentes ya funcionales (`Characters.tsx`, `ChatView.tsx`, `Layout.tsx`, `Login.tsx`, `Register.tsx`), sin tocar lógica.
**Basado en:** [`rphub-ai-frontend-diseno-tecnico.md`](rphub-ai-frontend-diseno-tecnico.md) §2 (identidad visual) e [`implementation_plan.md`](implementation_plan.md).

---

## 0. Cómo usar esta guía

Cada sección da: el **token/valor exacto**, la **clase Tailwind** que lo produce, y **dónde aplicarlo**. Es intencionalmente copiable — la idea es que la peguen directo en JSX/CSS sin reinterpretar nada.

---

## 1. Fundaciones: colores, tipografía, radios

### 1.1 Paleta — `tailwind.config.js`

```js
// tailwind.config.js
export default {
  theme: {
    extend: {
      colors: {
        base:      '#12100E',   // fondo de la app
        surface:   '#1C1815',   // cards, sidebar, inputs
        surface2:  '#252019',   // hover sobre surface, elementos elevados
        warm:      '#E8E1D3',   // texto principal
        muted:     '#A89F8C',   // texto secundario (metadata, placeholders)
        bronze:    '#8B6F47',   // acento de marca (links, focus, hover)
        'bronze-light': '#A6875C', // hover sobre elementos ya bronce
        rust:      '#C4472E',   // error / destructivo / estado activo fuerte
        sage:      '#5C6E5A',   // éxito / online / status positivo
      },
      fontFamily: {
        display: ['Fraunces', 'serif'],       // nombres de personajes, headers
        body:    ['Inter', 'sans-serif'],      // UI general, botones, labels
        mono:    ['"JetBrains Mono"', 'monospace'], // timestamps, modelo, hablante en chat
      },
      borderRadius: {
        card: '4px',    // cards grandes (character cards, mensajes)
        DEFAULT: '3px', // botones, inputs, chips — override del default de Tailwind
      },
      boxShadow: {
        'glow-bronze': '0 0 24px 4px rgba(139, 111, 71, 0.35)',
        'glow-bronze-sm': '0 0 12px 2px rgba(139, 111, 71, 0.25)',
      },
    },
  },
}
```

### 1.2 Fuentes — `index.html`

```html
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
```

### 1.3 Fondo global + scrollbar — `index.css`

```css
body {
  background-color: #12100E;
  background-image: radial-gradient(
    ellipse 80% 60% at 50% -10%,
    rgba(139, 111, 71, 0.08),
    transparent 60%
  );
  background-attachment: fixed;
  color: #E8E1D3;
  font-family: 'Inter', sans-serif;
}

/* Scrollbar oscuro y sutil */
::-webkit-scrollbar { width: 10px; height: 10px; }
::-webkit-scrollbar-track { background: #12100E; }
::-webkit-scrollbar-thumb {
  background: #252019;
  border-radius: 6px;
  border: 2px solid #12100E;
}
::-webkit-scrollbar-thumb:hover { background: #3a3227; }
```

---

## 2. Layout / Sidebar (`Layout.tsx`)

```tsx
// Sidebar
<aside className="w-64 h-screen bg-surface/70 backdrop-blur-md border-r border-white/5 flex flex-col">

// Link de navegación (estado normal)
<a className="block px-4 py-2.5 rounded text-muted font-body text-sm
              transition-colors duration-200
              hover:text-warm hover:bg-bronze/10">
  Characters
</a>

// Link de navegación (estado activo — usar NavLink de React Router con className función)
<NavLink
  className={({ isActive }) =>
    `block px-4 py-2.5 rounded font-body text-sm transition-colors duration-200 ${
      isActive
        ? 'text-bronze-light bg-bronze/15 border-l-2 border-bronze'
        : 'text-muted hover:text-warm hover:bg-bronze/10'
    }`
  }
>
  Chats
</NavLink>
```

**Nota sobre `backdrop-blur-md`:** requiere que el elemento detrás tenga contenido/color para notarse — si el sidebar está sobre el `body` liso, el efecto glass casi no se ve. Funciona mejor si el layout tiene el fondo con el gradiente radial de §1.3 detrás.

---

## 3. Tarjetas de personaje (`Characters.tsx`)

Hover **marcado**, como definiste: elevación notoria + glow fuerte + escala de imagen.

```tsx
<div className="group relative bg-surface rounded-card border border-white/5 overflow-hidden
                cursor-pointer transition-all duration-300 ease-out
                hover:-translate-y-2 hover:shadow-glow-bronze hover:border-bronze/40">

  {/* Imagen — contenedor con overflow-hidden para que el scale no se salga de la card */}
  <div className="aspect-[3/4] overflow-hidden bg-surface2">
    <img
      src={character.avatar_url}
      alt={character.name}
      className="w-full h-full object-cover transition-transform duration-500 ease-out
                 group-hover:scale-110"
    />
  </div>

  {/* Ficha de datos */}
  <div className="p-4 space-y-1.5">
    <h3 className="font-display text-lg text-warm leading-tight">
      {character.name}
    </h3>
    <p className="font-body text-sm text-muted line-clamp-2">
      {character.description}
    </p>

    {/* Tags */}
    <div className="flex flex-wrap gap-1.5 pt-1">
      {character.tags?.map(tag => (
        <span key={tag.id}
              className="font-mono text-[10px] uppercase tracking-wide
                         text-bronze-light bg-bronze/10 border border-bronze/20
                         rounded px-1.5 py-0.5">
          {tag.name}
        </span>
      ))}
    </div>
  </div>

  {/* Overlay al hover para reforzar el "dossier" */}
  <div className="absolute inset-0 bg-gradient-to-t from-base/90 via-transparent to-transparent
                  opacity-0 group-hover:opacity-100 transition-opacity duration-300
                  pointer-events-none" />
</div>
```

**Grid contenedor:**
```tsx
<div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-5 p-6">
```

### Botón "Iniciar chat"

```tsx
<button className="w-full mt-3 py-2 rounded font-body text-sm font-medium
                   border border-bronze/40 text-bronze-light bg-bronze/5
                   transition-all duration-200
                   hover:bg-bronze/20 hover:border-bronze hover:text-warm
                   active:scale-[0.98]">
  Iniciar chat
</button>
```

---

## 4. Chat — formato "guion de teatro" (`ChatView.tsx`)

### 4.1 Mensaje individual (sin burbujas y con Markdown)

```tsx
<div className="max-w-3xl mx-auto px-6 py-3">
  <span className="block font-mono text-[11px] uppercase tracking-widest
                    text-bronze-light mb-1.5">
    {message.role === 'user' ? persona.name : character.name}
  </span>
  <div className="font-display text-[19px] leading-relaxed text-warm whitespace-pre-wrap">
    <ReactMarkdown components={markdownComponents}>{message.content}</ReactMarkdown>
  </div>
</div>
```

Sin fondo, sin bordes, sin alineación a la derecha para el usuario — todos los mensajes fluyen igual, como texto de un guion. El único diferenciador es el nombre en mono arriba de cada bloque.
Se usa Markdown (`react-markdown`) con estilos específicos en el componente `markdownComponents`:
- *Itálicas* (acciones): `<em className="text-bronze/90 italic" />`
- **Negritas** (énfasis): `<strong className="font-bold text-bronze-light" />`
- Código en línea: `<code className="bg-white/5 rounded px-1.5 py-0.5 font-mono text-sm" />`

### 4.2 Mensaje en streaming (assistant escribiendo)

```tsx
<div className="max-w-3xl mx-auto px-6 py-3">
  <span className="flex items-center gap-2 font-mono text-[11px] uppercase
                    tracking-widest text-bronze-light mb-1.5">
    {character.name}
    <span className="flex gap-0.5">
      <span className="w-1 h-1 rounded-full bg-bronze animate-pulse [animation-delay:0ms]" />
      <span className="w-1 h-1 rounded-full bg-bronze animate-pulse [animation-delay:150ms]" />
      <span className="w-1 h-1 rounded-full bg-bronze animate-pulse [animation-delay:300ms]" />
    </span>
  </span>
  <div className="font-display text-[19px] leading-relaxed text-warm whitespace-pre-wrap">
    <ReactMarkdown components={markdownComponents}>{streamingContent}</ReactMarkdown>
    {!streamingContent.endsWith('\n') && <span className="inline-block w-[2px] h-4 bg-bronze ml-0.5 animate-pulse align-middle" />}
  </div>
</div>
```

Los tres puntitos (`animation-delay` escalonado) reemplazan al típico "..." — mismo efecto, más elegante con el tono editorial. El cursor parpadeante al final del texto (`<span>` bronce) refuerza que se está "escribiendo en vivo".

### 4.3 Input de mensaje (anclado abajo)

```tsx
<div className="sticky bottom-0 bg-base/95 backdrop-blur-sm border-t border-white/5 p-4">
  <div className="max-w-3xl mx-auto flex items-end gap-3">
    <textarea
      className="flex-1 bg-surface border border-white/10 rounded px-4 py-3
                 font-body text-sm text-warm placeholder:text-muted resize-none
                 outline-none transition-all duration-200
                 focus:border-bronze focus:ring-2 focus:ring-bronze/25"
      placeholder="Escribe tu mensaje..."
      rows={1}
    />
    <button className="shrink-0 px-5 py-3 rounded font-body text-sm font-medium
                       bg-bronze text-base transition-all duration-200
                       hover:bg-bronze-light active:scale-95
                       disabled:opacity-40 disabled:pointer-events-none">
      Enviar
    </button>
  </div>
</div>
```

Ese `focus:border-bronze focus:ring-2 focus:ring-bronze/25` es el estilo de foco elegido para **toda la app** (§ siguiente) — bordé fino + ring sutil, no el aro grueso por defecto del navegador.

### 4.4 Encabezado fijo (Top Bar)

```tsx
<div className="bg-base/95 backdrop-blur-sm border-b border-white/5 p-4 z-20">
  <div className="max-w-4xl mx-auto flex justify-between items-center">
    <div className="flex-1"></div>
    <div className="text-center flex-1">
      <p className="font-mono text-sm text-muted uppercase tracking-widest">
        Hablando con {character.name}
      </p>
    </div>
    <div className="flex-1 flex justify-end">
      <button className="text-muted hover:text-bronze-light transition-colors p-2 rounded-md hover:bg-white/5">
        <Settings size={18} />
      </button>
    </div>
  </div>
</div>
```
El encabezado debe estar posicionado fuera del contenedor `overflow-y-auto` que alberga los mensajes, para que siempre esté visible (fijo) sin importar cuánto scroll se haga.

---

## 5. Personas (Identidades de Rol)

El selector de Personas en la configuración del chat usa estilos de listas limpias:
- **Seleccionado:** `bg-bronze/10 border-bronze/50`
- **Normal:** `bg-surface border-white/5 hover:border-white/20`
- **Casilla Default:** `accent-bronze focus:ring-bronze` para el input tipo checkbox.
- **Avatar:** Circular `w-8 h-8 rounded-full` con un fallback monocromático.

---

## 6. Formularios de Auth (`Login.tsx` / `Register.tsx`)

### 6.1 Contenedor de la pantalla

```tsx
<div className="min-h-screen flex items-center justify-center bg-base relative overflow-hidden">
  {/* Degradado radial hacia el centro */}
  <div className="absolute inset-0 bg-[radial-gradient(ellipse_50%_50%_at_50%_45%,rgba(139,111,71,0.12),transparent_70%)]" />

  <div className="relative w-full max-w-sm space-y-8 px-6">
    <div className="text-center space-y-1">
      <h1 className="font-display text-3xl text-warm">naevis.ai</h1>
      <p className="font-body text-sm text-muted">Inicia sesión para continuar</p>
    </div>

    {/* form acá */}
  </div>
</div>
```

### 6.2 Input estándar (mismo patrón de foco que el chat)

```tsx
<div className="space-y-1.5">
  <label className="font-mono text-[11px] uppercase tracking-wide text-muted">
    Email
  </label>
  <input
    type="email"
    className="w-full bg-surface border border-white/10 rounded px-3.5 py-2.5
               font-body text-sm text-warm placeholder:text-muted/60
               outline-none transition-all duration-200
               focus:border-bronze focus:ring-2 focus:ring-bronze/25"
  />
</div>
```

### 5.3 Mensaje de error (server error de la mutation)

```tsx
{error && (
  <p className="font-body text-sm text-rust bg-rust/10 border border-rust/30
               rounded px-3 py-2">
    {error}
  </p>
)}
```

### 6.4 Botón primario de submit

```tsx
<button
  type="submit"
  disabled={isPending}
  className="w-full py-2.5 rounded font-body text-sm font-medium
             bg-bronze text-base transition-all duration-200
             hover:bg-bronze-light active:scale-[0.98]
             disabled:opacity-50 disabled:pointer-events-none">
  {isPending ? 'Ingresando…' : 'Ingresar'}
</button>
```

### 5.5 Link secundario (ir a Register / ir a Login)

```tsx
<p className="text-center font-body text-sm text-muted">
  ¿No tenés cuenta?{' '}
  <Link to="/register" className="text-bronze-light hover:text-bronze underline underline-offset-4">
    Registrate
  </Link>
</p>
```

---

## 6. Reglas de consistencia (para no romper el sistema después)

- **Radio:** `rounded` (3px) para botones/inputs/chips chicos; `rounded-card` (4px) para cards grandes. No usar `rounded-lg`/`rounded-xl` de Tailwind en ningún lado — rompe la estética angulosa/editorial.
- **Foco:** siempre `border-bronze` + `ring-2 ring-bronze/25`, nunca el outline azul por defecto del navegador ni `ring-blue-500` (viene por defecto en algunos componentes shadcn si no se sobreescribe el tema).
- **Jerarquía tipográfica:** `font-display` (Fraunces) solo para nombres propios (personajes, título de la app) y headers de sección. Todo lo demás — botones, labels, cuerpo de UI — en `font-body` (Inter). `font-mono` reservado para metadata (nombres de hablante en el chat, timestamps, tags, modelo/temperatura).
- **Bronce como único acento de interacción:** hover, focus, links, botones primarios — todos en la familia `bronze`. `rust` solo para error/destructivo. `sage` solo para éxito/estado online. No introducir un cuarto color de acento sin actualizar esta guía.
- **Transiciones:** `duration-200` para micro-interacciones (hover de link, focus de input), `duration-300`/`duration-500` para movimientos más grandes (elevación de card, escala de imagen). No usar transiciones de más de 500ms — se siente lento, no premium.

---

## 7. shadcn/ui — ajuste del tema base

Si ya inicializaste componentes de shadcn (`Button`, `Input`, `Dialog`, etc.), sus estilos por defecto vienen con la paleta neutra de shadcn (grises, radio de 8px) — van a chocar con esta guía hasta que ajustes las variables CSS que shadcn lee en `index.css`:

```css
:root {
  --background: 20 13% 6%;      /* ~#12100E en HSL */
  --foreground: 40 25% 88%;      /* ~#E8E1D3 en HSL */
  --primary: 30 24% 39%;         /* ~#8B6F47 en HSL */
  --primary-foreground: 20 13% 6%;
  --border: 0 0% 100% / 0.1;
  --radius: 0.1875rem;           /* 3px, coherente con §6 */
}
```

Con esto, los componentes de shadcn heredan la paleta automáticamente sin tener que sobreescribir clases una por una en cada uso.
