# Paddings y tipografía de la app

Guía de referencia tomada de la vista **Panel general** (`/app`). Define los paddings de
contenedores y la escala de tamaños de letra que deben cumplir las demás vistas del área
privada (clientes, préstamos, simulador, cuotas, pagos, cobros, caja, reportes,
configuración, suscripción y fichas de detalle).

La raíz tipográfica del proyecto es `15px` (`html { font-size: 93.75% }` en
`src/client/styles/base.css`), así que **1rem = 15px**. Por eso las medidas se escriben en
`rem` con tres decimales: el valor en px es el entero de referencia.

## Escala de tamaños de letra

La app usa una escala única de **cuatro tamaños de interfaz** más los títulos:
**11 / 12 / 13 / 15 px** y los títulos (`--text-lg` a `--text-hero`).

| Uso | Tamaño | Elemento |
|---|---|---|
| Título de tarjeta | **15px** | `.card-title`, `.kpi-value`, título del topbar |
| Secundario / etiquetas | **13px** | `.field-label`, `.chart-panel-*`, `.meta-row` |
| Subtítulos y datos de tabla | **12px** | `.card-subtitle`, `.table th`, `.table td` |
| Texto pequeño / indicadores | **11px** | `.field-hint`, `.kpi-label`, `.kpi-meta`, `.stat-label`, `.badge` |
| Títulos de sección | **var(--text-lg) – var(--text-hero)** | `h1`–`h4`, `.plan-summary-title` |

Para asignar un tamaño puntual usa las clases utilitarias de `utilities.css`
(`.text-2xs`, `.text-xs`, `.text-sm`, `.text-base`, `.text-lg`, `.text-xl`,
`.text-2xl`, `.text-3xl`); evitan repetir `font-size` en estilos en línea.

Tokens equivalentes en `tokens.css`:

```css
--text-2xs: 0.733rem; /* 11px */
--text-xs: 0.8rem;    /* 12px */
--text-sm: 0.867rem;  /* 13px */
--text-base: 1rem;    /* 15px */
--text-lg: 1.1875rem; /* 17.8px */
--text-xl: 1.375rem;  /* 20.6px */
--text-2xl: 1.625rem; /* 24.4px */
--text-3xl: 2.025rem; /* 30.4px */
```

## Escala de paddings

Cinco tokens en `tokens.css` (`--pad-2xs` 5px, `--pad-xs` 7px, `--pad-sm` 10px,
`--pad-md` 12px, `--pad-lg` 15px) sustituyen los paddings literales de contenedores.

| Contenedor | Padding | px reales |
|---|---|---|
| `main.app-content` | `1rem` (4 lados) · móvil `12px 8px 72px` | 15px |
| `.card` | `var(--pad-lg)` (móvil `var(--pad-md)`) | 15px |
| `.card.card-table` | `var(--pad-md)` arriba · `0` a los lados y abajo (la cabecera conserva `var(--pad-md)` horizontal) | 12px |
| `.panel`, `.chart-panel`, `.summary-strip`, `.modal-body` | `var(--pad-md)` | 12px |
| `.kpi` | `var(--pad-md)` (móvil `var(--pad-sm)`) | 12px |
| `.modal-header`, `.modal-footer` | `var(--pad-sm) var(--pad-md)` | 10px / 12px |
| `.alert` | `var(--pad-md)` (móvil `var(--pad-sm)`) | 12px |
| `.kpi-grid` | `var(--pad-xs)` | 7px |
| `.table th`, `.table td` | `var(--pad-2xs) var(--pad-xs)` | 5px arriba/abajo · 7px a los lados |
| `.menu-item`, `.notification`, `.plan-option`, `.plan-quote`, `.filters-panel` | `var(--pad-xs) var(--pad-sm)` | 7px / 10px |
| `.plan-choice`, `.client-detail-card` | `var(--pad-sm) var(--pad-md)` | 10px / 12px |
| `.dashboard-stack`, `.dashboard-grid`, `.card-header`, `.chart-with-panel`, `.chart-main` | `0` | 0 |

Las medidas grandes de layout (`.empty`, `.app-content`, secciones de la landing)
siguen usando los tokens `--space-*`.

## Tablas

**Todas las tablas de la app usan únicamente `className="table"`** dentro de
`.table-wrap` (con `.pagination` cuando aplica). `.dashboard-table`, `.comparison`,
`.mini-table-row` y `.schedule-preview-row` se migraron a `.table`; solo quedan
modificadores contextuales (`.plan-compare`, `.dashboard-table-wrap`, `.comparison`,
`.bento-visual`, `.panel-visual`) para anchos, columnas y el scroll del panel.
Las antiguas variantes (`table-compact`, `table-centered`, `table-first-left`,
`client-table`) también quedaron unificadas en `.table`:

- Alineación de referencia (tabla de clientes): **todo centrado** excepto la primera
  columna y `.cell-contact`, que van a la izquierda; `.cell-actions` centrada.
- Todas las tablas muestran paginación (componente `Pagination`) con un selector de
  filas por página: **10, 20, 50 y 100** (por defecto 10). Al cambiar el tamaño se
  vuelve a la página 1. El contenedor `.table-wrap` es flex en columna y la barra
  `.pagination` se ancla al fondo (`margin-top: auto`); las vistas de listado ocupan
  toda la altura disponible para que la barra no suba cuando hay pocos datos.
- Todas las vistas comparten el mismo contenedor y CSS global (`.table-wrap`, `.table`,
  `.pagination`); no hay clases de tabla por vista. La barra `.pagination` es
  `position: sticky; left: 0` para quedar fija cuando la tabla se desplaza en horizontal.
- `.pagination` es siempre de **una sola línea** (`flex-wrap: nowrap`) y se adapta a su
  propio ancho con `container-type: inline-size` (no al del viewport): por debajo de
  `620px` los botones Anterior/Siguiente pasan a ser solo flechas (`.pagination-button-label`
  oculto), por debajo de `420px` se oculta "Mostrar" y por debajo de `340px` también
  "por página"; el resumen se recorta con elipsis si aún no cabe. En `.card-table` y en
  móvil (`≤640px`) la barra usa `padding: 4px 6px` y `gap: 0.35rem` para ganar altura.
- El contenedor `.table-wrap` nunca se encoge: su `min-height` equivale siempre a
  **10 filas + cabecera + paginación** (~`400px`), aunque haya menos datos o esté
  vacío. Dentro de `.card` o modales conserva su alto natural (`min-height: 0`).
- Datos y cabecera a **12px**; cabecera `font-weight: 600`, color `--text-faint`,
  fondo `--surface-1`, sin mayúsculas forzadas ni `letter-spacing`.
- Celdas con `padding: 0.333rem 0.467rem` (5px / 7px), `line-height: 1.4`, texto en
  color `--text` y separador inferior de 1px.
- Fila `:hover` con `rgba(var(--ink-rgb), 0.03)`; última fila sin borde inferior.
- Cabecera `sticky` con línea inferior `box-shadow: inset 0 -1px 0 var(--border)` para
  que el borde no desaparezca al hacer scroll.
- `.table-wrap`: borde, radio `--radius-lg` y fondo `--surface-1` (actúa como tarjeta),
  barra de scroll fina (`6px`) y `overscroll-behavior: contain`.
- Cuando la tabla ya vive dentro de una `.card` (reportes, suscripción),
  `.card > .table-wrap` no repite borde, radio ni fondo.
- Las vistas de listado (clientes, préstamos, cuotas, pagos y cobros) ponen
  `.table-wrap` directamente bajo la toolbar, sin `.card` intermedia, para que la
  tabla ocupe todo el ancho disponible.
- Todas las filas de datos tienen la misma altura mínima (`32px`), con
  `white-space: nowrap` para que no se partan en dos líneas; si la tabla no cabe a lo
  ancho, se desplaza horizontalmente dentro de `.table-wrap`.
- Los nombres (cliente) van en negrita (`font-weight: 600`): `.cell-strong` en
  préstamos, pagos, cuotas, cobros, clientes y ficha de cliente.
- Acciones compactas para que no inflen la fila: `.table .icon-button` de `22×22px`
  sin borde, padding ni fondo; `.table .btn-sm` de `22px` de alto. **Todos los iconos
  dentro de una tabla usan el mismo tamaño**: `--table-icon-size: 15px`, aplicado a
  `.table .icon-button svg` y `.table .btn-sm > svg` (también en móvil y modales); el
  área clicable del botón puede variar sin cambiar el tamaño del icono.
- Celdas con código + dato secundario (préstamos): `.cell-main` en línea y `.cell-meta`
  a `10px` (`line-height: 1.2`), sin aumentar el alto de la fila.
- Reparto general de columnas en `.table` (aplica a todas las tablas, incluidas las
  del panel): `width: 100%` con `table-layout: auto`. La **primera y la última**
  columna se fijan a su contenido con `width: 1%` (pegadas a los bordes izquierdo y
  derecho) y las **intermedias** usan `width: 15%`: el navegador reparte el espacio
  sobrante en partes iguales entre ellas y cada una crece por encima de su parte
  solo si su contenido lo exige, sin recortar texto. Si el contenido no cabe, la
  tabla scrollea dentro de `.table-wrap`.
- Con menos de 4 columnas visibles (p. ej. al ocultar columnas con el selector
  "Columnas") no hay intermedias que repartir: la primera y las intermedias quedan a
  su contenido (`width: 1%`) y solo la última absorbe el sobrante, alineada a la
  derecha (`width: auto; text-align: right`). Se detecta con
  `.table:not(:has(thead th:nth-child(4)))`.
- En el panel (`.card-upcoming`, `.card-payments`) se mantiene la cabecera `sticky`
  dentro de `.table-wrap.dashboard-table-wrap` y su barra de scroll oculta; la tabla
  anula el `min-width` para caber en la tarjeta.
- Dentro de un modal `.modal .table` también anula el `min-width: 720px` para que la
  tabla se ajuste al ancho disponible (p. ej. el "Calendario de cuotas") y solo
  scrollee si el contenido no cabe. En el detalle de préstamo el
  `.detail-grid--loan` usa `minmax(0, 1fr) minmax(240px, 280px)` para que la columna
  de tablas ocupe el resto y la tarjeta "Condiciones" quede estrecha (280px).
- `.card-table` es el modificador para tarjetas cuyo contenido es una tabla: anula el
  padding lateral e inferior de `.card` (la tabla y la paginación llegan a los bordes,
  con `overflow: hidden` para respetar el radio) y deja el inset horizontal solo en la
  cabecera y en el contenido intermedio (p. ej. `.progress`). Dentro de `.card-table`
  la barra `.pagination` usa el padding compacto `4px 6px` y una sola línea. Se usa en
  `.card-upcoming`, `.card-payments` y la tarjeta "Calendario de cuotas" del detalle
  de préstamo.

## Modales

- `.modal`: fondo `--surface-1`, borde `--border`, radio `--radius-lg`.
- `.modal-header`: `padding: 0.8rem 1rem`; `.modal-body`: `1rem`; `.modal-footer`: `0.8rem 1rem`
  (equivalente a los `1rem` del contenedor general).
- `.modal-title` a **15px**; `.modal-description` (subtítulo) a **12px**.
- Ficha de cliente dentro del modal (`.client-detail*`): `.stat-value` a **15px**, etiquetas
  `dt`/`stat-label` a **10px**, `dd` y notas a **12px**, títulos de sección a **12px**
  seminegrita sin mayúsculas y sin icono, y estados como texto plano (sin píldora).
- Los datos del cliente (ID, cédula, teléfono, correo, dirección) van dentro de
  `.client-detail-card` (tarjeta con borde, fondo `--surface-2`, radio `--radius-lg` y
  `padding: 0.8rem`, menos que una `.card`) con el título "Detalles del cliente".
- La ficha del cliente es **solo modal** (`ClientDetailModal`, abierto desde clientes,
  panel general, cuotas y detalle de préstamo con `useClientDetailModal`): contiene
  resumen de saldos, "Información del usuario" (`.client-detail-card` + `.client-detail-meta`)
  con botones rápidos `Llamar` / `WhatsApp`, la tabla de préstamos, Documentos (subir,
  previsualizar, renombrar, descargar y eliminar), Referencias y Notas internas. La ruta
  `/app/clientes/:id` ya no existe.
- **≤640px**: el modal se monta en un portal fuera de `.app-shell`, así que replica la
  escala móvil del panel con reglas propias (`.overlay` con `0.5rem`, `.modal` a ancho
  completo, `.card` a `0.8rem`/radio 12px, `.table th` a 9px, `.badge` a 10px, `.alert`
  a 12px, `.summary-strip` en columnas de `minmax(96px, 1fr)` con `.stat-value` a 0.95rem).
- En la cabecera del detalle de préstamo (`.modal-xl`) el botón "Ver cliente" conserva su
  texto hasta 340px de ancho; en el resto de modales los botones de cabecera quedan solo
  con icono por debajo de 480px.

## Excepciones responsive (se mantienen)

- **Scroll en todas las vistas**: `.app-main` mide `100dvh` con `overflow: hidden` y la
  topbar no se encoge (`flex-shrink: 0`), así que el único contenedor con scroll es
  `main.app-content` (`flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain`).
  El contenido nunca pasa por detrás de la topbar. Las vistas `data-fill` (panel y
  clientes) conservan su scroll interno propio.
- **Barras de herramientas (≥641px)**: buscador, selects, segmented (`radio`) y botones
  (Columnas, Exportar, Filtros, Nuevo/Agregar) usan la escala de la tabla: `12px` de
  texto y `30px` de alto; las pestañas del segmented miden `24px` (caja de `30px`).
  Las barras usan `container-type: inline-size` y se reparten en **1, 2 o 3 filas** según
  el ancho de la propia barra (≥955px / 561-954px / ≤560px), llenando siempre el ancho:
  el buscador absorbe el espacio libre, el segmented reparte sus pestañas y las acciones
  (Filtros, Columnas, Exportar, Nuevo) se estiran en columnas iguales cuando bajan de
  línea. La barra de pagos hace lo mismo con su buscador, selects y fechas. En móvil se
  mantienen los tamaños táctiles (`34px` / `38px`).
- En **Cuotas** y **Pagos** las acciones (Columnas, Vencen hoy, Exportar, Registrar pago)
  viven dentro de la propia barra (`.toolbar-end`), no en un `PageHeader` aparte, para que
  todas las piezas se repartan juntas y no quede una fila con hueco.
- **Fechas**: todo `Input type="date"` muestra el placeholder `día/mes/año` (title
  `Día/Mes/Año`) mientras está vacío, en lugar del formato nativo `dd/mm/aaaa`. El
  `Input` lo aplica por defecto y en la barra el placeholder usa el mismo tamaño (12px)
  que el texto del campo.
- **≤1120px**: `.kpi` pasa a `padding: 0.533rem 0.6rem` (8px / 9px) y el panel de la
  gráfica se coloca debajo de la gráfica.
- **≤760px**: el `dashboard-grid` pasa a una sola columna.
- **≤640px**: densidad móvil (`.app-shell .card`, `.app-shell .table`, `.app-shell .kpi`,
  `.app-content` con espacio para la barra inferior, etc.).
- `.stat-value` es una cifra de exhibición de fichas/planes, fuera de la escala de
  contenedores del panel.

## Auditoría de vistas

Valores computados verificado en navegador (ventana de escritorio, datos demo):

| Vista | `app-content` | `.card` | `.card-title` | `.card-subtitle` | `.table th/td` | Estado |
|---|---|---|---|---|---|---|
| `/app` (referencia) | 15px | 16px | 15px | 12px | 12px · 5/7px | ✔ |
| `/app/clientes` | 15px | — | — | — | 12px · 5/7px | ✔ |
| `/app/clientes/:id` (ahora modal `ClientDetailModal`) | — | 12px | 15px | 12px | 12px · 5/7px | ✔ |
| `/app/prestamos` | 15px | — | — | — | 12px · 5/7px | ✔ |
| `/app/prestamos/nuevo` | 15px | 16px | 15px | 12px | — | ✔ |
| Detalle de préstamo (modal `LoanDetailModal`, antes `/app/prestamos/:id`) | — | 16px | 15px | 12px | 12px · 5/7px | ✔ |
| `/app/simulador` | 15px | 16px | 15px | 12px | — | ✔ |
| `/app/cuotas` | 15px | — | — | — | 12px · 5/7px | ✔ |
| `/app/pagos` | 15px | — | — | — | 12px · 5/7px | ✔ |
| `/app/cobros` | 15px | 16px | — | — | 12px · 5/7px | ✔ |
| `/app/caja` | 15px | 16px | 15px | 12px | 12px · 5/7px | ✔ |
| `/app/reportes` | 15px | 16px | 15px | 12px | 12px · 5/7px | ✔ |
| `/app/configuracion` | 15px | 16px | 15px | 12px | — | ✔ |
| `/app/suscripcion` | 15px | 16px | 15px | 12px | 12px · 5/7px | ✔ |
| `/app/planes` | 15px | 16px | 15px | 12px | 12px · 5/7px | ✔ |

### Hallazgos corregidos

1. `main.app-content` tenía `padding-bottom` de `0.45rem` en vistas `data-fill` (clientes)
   y `padding` reducido en `data-wide` (ficha de cliente) → ahora `1rem` en los 4 lados.
2. Los tokens de tipografía daban valores con decimales (`12.19px`, `13.13px`, `15.94px`)
   → ajustados a `12px`, `13px` y `15px`.
3. `.table` usaba `13.13px` en datos y cabecera `10px` en mayúsculas → ahora `12px`
   ambos, cabecera en minúsculas normales.
4. Celdas `.table` y `.table-compact` con `padding: 0.4rem 0.7rem` / `0.38rem 0.55rem`
   → ahora `0.333rem 0.467rem` (5px / 7px).
5. `.panel` y `.summary-strip` usaban `0.85rem` y `0.65rem` → ahora `0.8rem` (12px),
   igual que `.chart-panel`.
6. `.card` ya estaba en `1.067rem` (16px) por el ajuste previo del panel.
7. Los 36 valores `font-size` repartidos en el CSS y los 85 tamaños en línea del
   TSX quedaron consolidados en la escala de 4 tamaños (`--text-2xs`, `--text-xs`,
   `--text-sm`, `--text-base`) más los tokens de título; los tamaños puntuales se
   aplican con las clases utilitarias de `utilities.css`.

## Archivos implicados

- `src/client/styles/tokens.css` — tokens de tipografía.
- `src/client/styles/base.css` — base tipográfica y utilidades de color.
- `src/client/styles/utilities.css` — clases `.text-2xs` … `.text-3xl`.
- `src/client/styles/layout.css` — `app-content`, `data-fill`, `data-wide`.
- `src/client/styles/components.css` — `.card`, `.panel`, `.table`, `.table-compact`.
- `src/client/styles/pages.css` — panel, tablas del panel, escala tipográfica del panel.
