# Overhaul de Diseño UI/UX (Aesthetics & Premium Feel)

La funcionalidad principal ya está lista. Ahora el objetivo es elevar la interfaz para que se vea **hermosa, moderna y premium**, cumpliendo a rajatabla con el documento de diseño y dándole ese toque "WOW" que esperas de una aplicación de roleplay de alto nivel.

## Propuesta de Cambios Visuales

Actualmente, Tailwind está funcionando pero no tenemos cargadas las tipografías correctas, ni estamos aprovechando las micro-animaciones, sombras y degradados que hacen que una app se sienta viva.

### 1. Tipografías y Estilos Globales
* **Fuentes**: Importar `Fraunces` (Serif elegante para títulos), `Inter` (Sans limpia para la interfaz) y `JetBrains Mono` (para metadatos técnicos) desde Google Fonts en el `index.html`.
* **Scrollbars y Fondos**: Personalizar las barras de desplazamiento (scrollbars) para que sean oscuras y sutiles. Añadir un sutil ruido (noise) o degradado radial al fondo global (`#12100E`) para darle profundidad, en lugar de un color plano.

### 2. Layout y Navegación (`Layout.tsx`)
* **Sidebar Premium**: Añadir un efecto translúcido sutil (glassmorphism) al menú lateral.
* **Micro-animaciones**: Transiciones suaves al pasar el ratón por encima de los enlaces (`hover`), cambiando sutilmente el color del texto y el fondo con acentos color bronce (`#8B6F47`).

### 3. Catálogo de Personajes (`Characters.tsx`)
* **Tarjetas Estilo Dossier/Ficha**: En lugar de simples cajas cuadradas, las tarjetas tendrán un diseño vertical más refinado, parecidas a fichas de rol clásicas.
* **Efectos Hover**: Al pasar el cursor, la tarjeta se elevará ligeramente (transform) con un sutil resplandor bronce (box-shadow glow).
* **Botones Elegantes**: Rediseñar los botones para que no se vean genéricos, utilizando bordes delgados, fondos semi-transparentes y transiciones fluidas.

### 4. Interfaz de Chat (`ChatView.tsx`)
* **Adiós a las burbujas estilo WhatsApp**: Tal como pide tu documento de diseño, implementaremos un formato tipo "Guion de Teatro" (manuscrito). 
* El nombre de quien habla (User o Assistant) irá alineado a la izquierda en una tipografía monospace elegante y pequeña (`text-accent`), seguido del texto en tipografía Serif (`textWarm`), que le da una vibra mucho más literaria y narrativa.
* **Input Area**: Un cuadro de texto en la parte inferior anclado suavemente, con un botón estilizado y sutiles indicadores de que la IA está "escribiendo".

### 5. Pantallas de Auth (`Login` y `Register`)
* Centrar los formularios en la pantalla sobre fondos profundos con un degradado radial sutil hacia el centro.
* Inputs minimalistas, sin bordes toscos, enfocados puramente en la línea inferior (underline) o con bordes muy finos y suaves anillos (rings) al hacer focus.

## User Review Required
> [!IMPORTANT]  
> Este es un cambio puramente visual que tocará casi todos los archivos del frontend para aplicar las clases de Tailwind y estilos correctos.
> ¿Estás de acuerdo con la dirección (tipografía elegante, modo oscuro premium, formato guion en el chat)? Si apruebas, comenzaré inmediatamente a inyectarle diseño a toda la app.
