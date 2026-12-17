# Documentación en línea (Inline Documentation)

Guía para comentar el código de Credibas de forma consistente. El objetivo es
que cualquier persona (o IA) encuentre una variable, entienda una decisión y
sepa por qué un valor es el que es sin recorrer medio proyecto.

El código se entiende solo; el comentario explica **lo que el código no dice**:
la intención, la regla de negocio, la unidad y el motivo.

## 1. Qué se comenta siempre

1. **Símbolos exportados** (componentes, funciones, helpers y tipos): un bloque
   JSDoc `/** ... */` de una o dos frases justo encima, con el propósito.
2. **Constantes de negocio y umbrales** (números mágicos): por qué ese valor y
   su unidad. Ejemplo: `/** Días totales de tolerancia del plan ... */` sobre `graceDays`.
3. **Variables derivadas** cuyo cálculo no es evidente: fórmula, unidad y qué
   representa. Ejemplo: `toleranceLeft` en `SubscriptionPage`.
4. **Condiciones no obvias**: por qué ese corte (por ejemplo, un umbral de
   días o un límite de ancho). No se comenta `if (x)` cuando es obvio.
5. **Efectos secundarios y orden**: listeners, `createPortal`, scroll, foco,
   temporizadores y cualquier paso que dependa de que otro ocurra antes.
6. **Reglas CSS** que responden a una decisión de diseño: comentario `/* ... */`
   encima de la regla (por ejemplo, `.card-table` sin padding lateral).
7. **Excepciones**: por qué un selector excluye un caso (por ejemplo,
   `.field-hint-wrap` en `.card-table`).

## 2. Qué no se comenta

- Lo que ya dicen el nombre o el tipo (`// suma` sobre `total = a + b`).
- Código comentado: se elimina; para recuperarlo está el historial de git.
- La firma repetida en texto si el JSDoc solo añade el nombre.
- Comentarios en inglés en archivos de interfaz en español.

## 3. Cómo se escribe

- **JSDoc** `/** ... */` para símbolos exportados y helpers no evidentes.
- **Línea** `// ...` para el porqué de una línea o un bloque local.
- **CSS** `/* ... */` justo encima de la regla, con la decisión de diseño.
- En español correcto, con tildes, `ñ` y signos de apertura; los
  identificadores y nombres técnicos van sin tildes (`kebab-case` o
  `camelCase`), como fija la sección 6.4 de las reglas.
- Frases cortas: primero qué hace o por qué existe; después el detalle.
- El comentario va encima de lo que explica, no al final de la línea
  (salvo valores muy cortos como `const MAX = 10; // días`).
- Si cambia el código, se actualiza el comentario en el mismo cambio.

## 4. Nombres fáciles de encontrar

Para que una búsqueda en el editor encuentre la variable sin ambigüedad:

| Tipo | Convención | Ejemplo |
| --- | --- | --- |
| Booleano | prefijo `is`, `has`, `can`, `should`, `needs` | `hasPermission`, `isBelow` |
| Importe | sufijo `Cents` | `amountCents`, `totalCents` |
| Tasa | sufijo `Bps` (puntos base) | `periodicRateBps` |
| Días | sufijo `Days` | `graceDays`, `toleranceDays` |
| Fecha/hora | sufijo `At` | `issuedAt`, `graceEndsAt` |
| Milisegundos | sufijo `Ms` | `debounceMs` |
| Identificador | sufijo `Id` | `orgId`, `clientId` |
| Constante | `UPPER_SNAKE_CASE` | `PAYMENT_WHATSAPP_NUMBER` |
| Componente | `PascalCase` | `FieldHint`, `SubscriptionPage` |
| Clase CSS / token | `kebab-case` | `.card-table`, `--ui-primary` |

Reglas de nombre:

- Un concepto, un nombre: no alternar `client`/`customer` ni `plan`/`product`.
- Sin abreviaturas propias: `pageSize`, no `ps`; `previous`, no `prev` cuando
  haya ambigüedad.
- Si una variable necesita una unidad, la unidad está en el nombre o en el
  comentario, no solo en el valor.
- Los tipos compartidos entre cliente y worker viven en `src/shared`; no se
  repiten uniones (`'monthly' | 'yearly'`, `'NIO' | 'USD'`) en cada archivo.

## 5. Ejemplos del proyecto

```ts
/** Número de WhatsApp de pagos; formato internacional sin «+» ni espacios. */
const PAYMENT_WHATSAPP_NUMBER = '50584774288';
```

```ts
/**
 * Estado de los días restantes del período: etiqueta legible, tono visual y
 * aviso de tolerancia. `daysUntil` devuelve un número negativo si ya venció.
 */
function billingDays(end: string) { /* ... */ }
```

```css
/* Contenido intermedio de una tarjeta con tabla conserva el inset lateral.
   El botón informativo (`.field-hint-wrap`) se excluye porque su posición la
   fija la tarjeta. */
.card-table > :not(.card-header):not(.table-wrap):not(.pagination):not(.field-hint-wrap) {
  margin-inline: var(--pad-md);
}
```

## 6. Lista de verificación antes de entregar

- [ ] Cada componente, función y tipo exportado tiene su JSDoc de propósito.
- [ ] Las constantes de negocio y los números mágicos explican por qué y la
      unidad.
- [ ] Las variables derivadas con cálculo no evidente llevan comentario.
- [ ] Los nombres usan los prefijos y sufijos de la tabla (unidad o momento
      visibles de un vistazo).
- [ ] No hay código comentado ni comentarios que repitan lo obvio.
- [ ] Los comentarios están en español con ortografía correcta; los
      identificadores y nombres técnicos, sin tildes.
- [ ] Las reglas CSS con una decisión de diseño tienen su comentario encima.

## 7. Funciones y vocabulario compartido (no duplicar)

Antes de escribir un helper, revisar si ya existe uno general:

| Necesidad | Dónde vive |
|---|---|
| Importes, fechas, números, plurales | `src/client/lib/format.ts` (`money`, `dateShort`, `formatNumber`, `plural`, `daysUntil`…) |
| Estados, métodos y etiquetas de negocio | `src/client/lib/status.ts` |
| Acciones y entidades del registro de auditoría en español | `src/client/lib/audit.ts` (`auditActionLabel`, `auditEntityLabel`) |
| Paginación (`slicePage`, `usePagination`, `TABLE_PAGE_SIZE`) | `src/client/hooks/usePagination.ts` |
| Límites, complementos y sus etiquetas/unidades | `src/shared/plans/metrics.ts` (`PLAN_METRICS`, `planMetricLabel`, `planMetricNoun`, `formatPlanLimit`, `formatPlanLimitValue`) |
| Permisos y roles (etiquetas, grupos por módulo, coherencia vista → acciones, plantillas) | `src/shared/rbac.ts` (`PERMISSIONS`, `PERMISSION_GROUPS`, `PERMISSION_LABELS`, `effectivePermissions`, `togglePermission`, `ROLE_TEMPLATES`) |
| Reglas de negocio de préstamos, cuotas y dinero | `src/shared/finance/*`, `src/shared/billing/*` |

Reglas:

- Las vistas **consumen** estos módulos; no vuelven a definir `formatX`, `paginate`,
  `LIMIT_LABELS`, `METRICS` ni aritmética de dinero (`Math.round(x * 100)` para
  centavos se centraliza en `parseMoneyToCents`).
- El worker y el cliente comparten vocabulario por `src/shared/` (p. ej. las
  etiquetas de límites que usan la API y la UI salen del mismo `PLAN_METRICS`).
- Excepción: el panel general (`modules/dashboard`) mantiene sus helpers de
  gráficas (`monthLong`, porcentajes de barras) porque solo existen ahí.
