# Producto, planes y dise?o

> Documento consolidado de Credibas. Planes, suscripciones, investigaci?n de precios, identidad visual, patrones de UI y progreso del producto.
>
> Re?ne: `PLANES-Y-MODULOS.md`, `SUBSCRIPTIONS.md`, `SUSCRIPCIONES-MODULARES-DIAGNOSTICO.md`, `PRICING-RESEARCH.md`, `BRAND-IDENTITY.md`, `UI-PADDINGS-Y-TIPOGRAFIA.md`, `PROGRESO-CREDIBAS.md`.

---

<!-- Fuente original: docs/PLANES-Y-MODULOS.md -->

## Planes, módulos y pagos

> Datos leídos de la base local el **2026-12-15**. La fuente de verdad es la tabla `plans` + `plan_limits` y se edita en **/admin/planes**. La landing y la app leen de ahí; no hay precios fijos en el código.

### 1. Planes y precios

| Plan | Mensual | Anual | Ahorro anual | Notas |
| --- | --- | --- | --- | --- |
| **Gratis** (`trial`) | $0 | — | — | Una sola vez por negocio, **14 días**. No se puede volver a elegir. |
| **Solo** (`solo`) | $10.00 | $100 | 2 meses | Prestamista individual |
| **Starter** (`starter`) | $14.90 | $149 | 2 meses | Negocio que empieza a delegar cobros |
| **Professional** (`professional`) | $39.90 | $399 | 2 meses | Equipo de cobranza y caja |
| **Business** (`business`) | $79.90 | $799 | 2 meses | Cartera y equipos ilimitados |

El plan Gratis ahora es público (`is_public = 1`) y sigue funcionando como prueba única de 14 días.

### 2. Límites por plan

| Límite | Gratis | Solo | Starter | Professional | Business |
| --- | --- | --- | --- | --- | --- |
| Usuarios (plazas) | 1 | 1 | 2 | 8 | Ilimitado |
| Admins / otros (resto) | 1 | 1 | 1 | 3 | Ilimitado |
| Cobradores | 0 | 0 | 1 | 5 | Ilimitado |
| Clientes | 30 | 100 | 200 | 1,000 | Ilimitado |
| Préstamos activos | 15 | 50 | 100 | 500 | Ilimitado |
| Exportaciones / mes | 2 | 5 | 10 | 50 | Ilimitado |
| Historial visible | 30 días | 90 días | 180 días | 730 días | Ilimitado |
| Almacenamiento | 50 MB | 100 MB | 250 MB | 2,048 MB | 10,240 MB |

Estos límites **sí se validan en el backend**: al superarlos la API responde `402 plan_limit_reached` con `metric`, `limit` y `current`. `-1` significa ilimitado. «Admins/otros» es `users − collectors`: no existe una métrica separada de admins.

\* Sucursales: sin módulo implementado. La migración `0019` retiró el límite `branches` de `plan_limits` y la métrica se quitó de la comparativa pública; no se anuncia hasta que exista la funcionalidad.

### 3. Módulos del producto

Los módulos core están disponibles en todos los planes; Cobranza básica, Equipo, Caja y Reportes se habilitan por `plan_modules` y el backend los bloquea con `module_not_in_plan` si el plan no los incluye. Lo que cambia además son los límites de la sección 2.

| Módulo (key) | Gratis | Solo | Starter | Professional | Business | Precio suelto |
| --- | --- | --- | --- | --- | --- | --- |
| Operación financiera (`core`) | ✓ | ✓ | ✓ | ✓ | ✓ | base |
| Gestión de clientes (`clients`) | ✓ | ✓ | ✓ | ✓ | ✓ | base |
| Equipo y roles (`team`) | — | — | ✓ | ✓ | ✓ | $3.00 / mes |
| Cobranza básica (`collections`) | — | — | ✓ | ✓ | ✓ | — |
| Cobranza avanzada (`cobranza_avanzada`) | — | — | — | — | — | no disponible (roadmap, inactiva) |
| Control de caja (`cash`) | — | — | Opcional $7.00 | ✓ | ✓ | $7.00 / mes |
| Reportes y auditoría (`reports`) | — | — | Opcional $6.00 | Opcional $6.00 | ✓ | $6.00 / mes |

Notas: `cobranza_avanzada` (rutas, GPS, WhatsApp) sigue en el catálogo como roadmap pero **inactiva y sin planes asignados** (migración `0019`): no se puede contratar ni se anuncia como incluida hasta que existan rutas. Las exportaciones de Clientes/Préstamos/Pagos consumen `exports_per_month` sin requerir el módulo `reports`.

| Módulo | Qué hace |
| --- | --- |
| **Panel** | KPIs de cartera, colocación vs. cobranza, próximos vencimientos y actividad reciente |
| **Clientes** | Expediente con identificación, teléfonos, referencias, notas, documentos y estado; exportación a Excel |
| **Préstamos** | Capital, tasa, frecuencia y método (cuota fija, interés plano, capital constante); calendario, comisiones, mora, días de gracia, reestructuración versionada, cancelación y exportación a Excel |
| **Simulador** | Cálculo de cuotas antes de desembolsar; no guarda nada |
| **Cuotas** | Calendario global con filtros por estado y fecha, mora acumulada |
| **Pagos** | Registro con distribución automática (mora → interés → capital → comisión), abonos a capital, comprobante por correo, reversión auditada y exportación a Excel |
| **Cobros** | Agenda por rango de días, asignación a cobradores, gestiones y promesas de pago |
| **Caja** | Apertura, movimientos manuales y automáticos, cierre con arqueo y diferencia |
| **Reportes** | Cartera, morosidad, envejecimiento (aging), pagos por período y flujo de caja; exportación a Excel |
| **Configuración** | Datos del negocio, preferencias financieras (mora, gracia, orden de aplicación), equipo, roles e invitaciones |
| **Suscripción** | Plan actual, uso, días restantes, facturas, plan gratis y solicitudes de cambio |
| **Administración** | Solo administrador de plataforma: resumen (MRR/ARR), organizaciones, planes y solicitudes |

### 4. Qué declara cada plan

Texto comercial guardado en `plans.features_json` (editable en /admin/planes):

| Plan | Incluye |
| --- | --- |
| **Gratis** | 30 clientes · 15 préstamos activos · 1 usuario · 50 MB de almacenamiento · 2 exportaciones al mes · 30 días de historial |
| **Solo** | 100 clientes · 50 préstamos activos · 1 usuario · 100 MB de almacenamiento · 5 exportaciones al mes · 90 días de historial |
| **Starter** | 200 clientes · 100 préstamos activos · 2 usuarios: 1 admin + 1 cobrador · cobranza básica · 250 MB · 10 exportaciones · 180 días de historial |
| **Professional** | 1,000 clientes · 500 préstamos activos · 8 usuarios: 3 admins + 5 cobradores · cobranza avanzada y control de caja incluidos · 2 GB · 50 exportaciones · 730 días de historial |
| **Business** | Clientes y préstamos ilimitados · usuarios y cobradores ilimitados · todos los módulos incluidos · 10 GB · exportaciones e historial ilimitados |

> Ojo: `features_json` es texto de marketing. Lo que el backend aplica son los módulos y límites. «Roles personalizados» y «sucursales» no están implementados y no deben prometerse.

### 5. Cómo se paga

```
Gratis (una vez, 14 días)
        │
        ▼
Solicitud de plan  ──►  pendiente  ──►  el administrador verifica el pago
                                            │
                             ┌──────────────┴──────────────┐
                             ▼                             ▼
                        Aprobada                     Rechazada
                  activa el plan,                 cierra con motivo;
                  factura pagada                  se puede reintentar
```

- **No hay cobro automático** ni el usuario puede activar un plan de pago por su cuenta.
- Una sola solicitud pendiente por negocio (índice único parcial).
- Al aprobar se crea la factura como **pagada** y se extiende el período (30 días mensual / 365 anual).
- Al vencer, la suscripción pasa a `expired` y se muestran los días restantes y la tolerancia de 3 días.
- El plan Gratis se marca con `organizations.free_plan_used_at`; al terminar devuelve `409` si se intenta reutilizar.
- El administrador también puede asignar un plan directamente desde **Admin → Organizaciones** (es quien define los planes).

### 6. Comparación de mercado (resumen)

| Referencia | Entrada | Media | Alta |
| --- | --- | --- | --- |
| **Credibas** | $10.00 | $14.90–$39.90 | $79.90 |
| Prestafolio (LatAm) | $10 | $25 | $50 |
| PrestaLider (Nicaragua) | ≈ $25 | ≈ $50 | ≈ $75–100 |
| LoanTabs | $9.99–12.99 | $19.99–24.99 | $54.99–69.99 |
| Lendbox | $25–29 | $89–149 | $185+ |
| Loandisk | $59 | $129–179 | $346 |

Los tres precios de Credibas coinciden con el tramo latinoamericano y quedan por debajo del global. Detalle y fuentes: [PRICING-RESEARCH.md](./PRICING-RESEARCH.md).

### 7. Dónde se cambia

| Qué | Dónde |
| --- | --- |
| Elegir un plan por defecto (stock) y compararlo | `/app/planes` |
| Precio mensual/anual, prueba, visibilidad y features | `/admin/planes` |
| Límites por plan | `/admin/planes` (formulario de límites) |
| Módulos y complementos | `/admin/catalogo` |
| Solicitudes y aprobación de pagos | `/admin/solicitudes` |
| Asignar plan a una organización | `/admin/organizaciones` |
| Plan gratis y duración | Plan `trial` en `/admin/planes` (`trial_days`) |

### 8. Catálogo comercial (Etapa 2 implementada)

Tablas nuevas: `modules`, `module_dependencies`, `plan_modules`, `addons`, `plan_addons`.
Administración: `/admin/catalogo` (API `GET /api/admin/catalog`, `POST/PATCH /api/admin/modules` y `/api/admin/addons`).

| Módulo | Clave | Precio | Incluido en |
| --- | --- | --- | --- |
| Operación financiera (núcleo) | `core` | $0 | Todos |
| Gestión de clientes (núcleo) | `clients` | $0 | Todos |
| Inteligencia y reportes | `reports` | $5 / $50 | Starter, Professional, Business |
| Cobranza | `collections` | $5 / $50 | Professional, Business |
| Caja y tesorería | `cash` | $5 / $50 | Professional, Business |
| Equipo y roles | `team` | $3 / $30 | Professional, Business |

| Complemento | Límite | Precio | Planes (máx.) |
| --- | --- | --- | --- |
| +500 clientes | `clients` | $3 / $30 | Starter 3 · Professional 5 · Business 10 |
| +500 préstamos activos | `active_loans` | $5 / $50 | Starter 2 · Professional 4 · Business 8 |
| +1 usuario | `users` | $2 / $20 | Starter 1 · Professional 5 · Business 10 |
| +5 GB de almacenamiento | `storage_mb` | $3 / $30 | Starter 2 · Professional 6 · Business 10 |
| +1 sucursal | `branches` | — | **Inactivo**: no existe la entidad |
| +180 días de historial | `history_days` | — | **Inactivo**: falta enforcement |

> El catálogo ya se administra desde la base de datos, pero **todavía no altera la facturación ni los límites**: el motor de precios y la contratación por organización son las etapas 3 y 4.

### 9. Motor de precios (Etapa 3 implementada)

- Cálculo puro en `src/shared/billing/pricing.ts` → `quoteSubscription(catalog, config)`.
- Carga del catálogo efectivo en `src/worker/services/pricing.ts` → `loadPlanCatalog(db, planKey)`.
- Endpoints: `GET /api/subscriptions/catalog` y `POST /api/subscriptions/quote`.
- Reglas aplicadas: todo en centavos, módulos incluidos no se cobran, núcleo obligatorio, dependencias satisfechas, complementos sin duplicar y con tope por plan, anual con descuento calculado.
- Errores con código propio (`dependency_missing`, `addon_quantity_exceeded`, etc.) y HTTP 400.

Ejemplos verificados:

| Configuración | Cálculo | Total |
| --- | --- | --- |
| Starter mensual | plan | $9.90 |
| Starter + Cobranza mensual | $9.90 + $5.00 | $14.90 |
| Professional anual + 2 × +500 clientes | $249 + 2 × $30 | $309.00/año (equivalente $370.80, ahorro $61.80) |
| Gratis + +500 clientes | complemento no disponible | HTTP 400 |

> El motor cotiza, pero **no cambia la suscripción ni emite facturas**; eso corresponde a las etapas 4 y 6.

### 10. Configuración por organización (Etapa 4 implementada)

Tablas nuevas: `subscription_modules`, `subscription_addons`, `subscription_change_history`. Se añadió `subscriptions.grace_ends_at`.

| Capacidad | Detalle |
| --- | --- |
| Configuración actual | `GET /api/admin/organizations/:id/subscription-config` |
| Vista previa | `POST .../subscription-config/preview` → cotización + límites excedidos |
| Aplicar cambio | `POST .../subscription-config` → guarda módulos, complementos e historial y audita |
| Límites efectivos | `plan_limits` + complementos activos; se usan en `assertCanAdd` y en `/api/subscriptions/current` |
| Bajar de plan | Se bloquea con `409` si el uso actual supera algún límite (`exceeded`) |
| Tolerancia | `grace_ends_at = fin del período + grace_days`; el job de expiración lo respeta |
| Historial | `subscription_change_history` guarda antes/después de cada cambio |

Al aplicar un cambio, los módulos quitados quedan en `status = 'canceled'` con `ends_at`; **no se borra ningún dato**. La facturación y el prorrateo siguen pendientes (etapa 6).

#### Pantalla administrativa

`/admin/organizaciones/:id/suscripcion`, accesible con el botón **Suscripción** de la lista de organizaciones:

- Elige plan y periodicidad (mensual o anual).
- Marca los módulos adicionales que quiera vender; los incluidos en el plan aparecen como «Incluido» y no se cobran.
- Ajusta complementos de capacidad con el máximo permitido por plan.
- Muestra la cotización en vivo con desglose (plan, módulos, complementos) y el total.
- Si el uso actual supera algún límite del plan elegido, lista los límites excedidos y **desactiva** el botón de aplicar.

Con esto se puede vender **un solo módulo** (por ejemplo, Cobranza a un Starter) sin cambiar de plan.

---

<!-- Fuente original: docs/SUBSCRIPTIONS.md -->

## Suscripciones y planes

### Estructura

- `plans`: plan comercial (precio mensual/anual, días de prueba, días de gracia, visibilidad, características).
- `plan_limits`: límites del plan como filas (`users`, `clients`, `active_loans`, `storage_mb`, `collectors`, `branches`, `exports_per_month`, `history_days`).
- `subscriptions`: una por organización (`UNIQUE(org_id)`), con ciclo mensual/anual y período vigente.
- `invoices` y `billing_payments`: facturación y pagos, con idempotencia por `(provider, provider_ref)`.
- `subscription_requests`: solicitudes de cambio de plan (`pending`, `approved`, `rejected`, `canceled`). Una pendiente por organización (índice único parcial).
- `organizations.free_plan_used_at`: marca el consumo del plan gratuito (una sola vez por negocio).
- `subscription_events`: bitácora de cambios y confirmaciones.
- `payment_methods`: tarjeta tokenizada por organización (solo token, marca, últimos cuatro y vencimiento; nunca el número completo ni el CVV).
- `billing_payments`: además de los pagos confirmados, guarda los **intentos de cobro** con `idempotency_key` única, `attempt_no`, error y `next_retry_at`.

**Los precios y límites se editan desde `/admin/planes`. No hay números fijos en el código.**

### Planes iniciales (hipótesis comercial)

| Plan | Mensual | Anual | Usuarios | Clientes | Préstamos activos | Cobradores |
| --- | --- | --- | --- | --- | --- | --- |
| Gratis (una sola vez) | — | — | 1 | 50 | 25 | 0 |
| Starter | USD 9,90 | USD 99 | 1 | 300 | 150 | 0 |
| Professional | USD 24,90 | USD 249 | 5 | 2.000 | 1.000 | 5 |
| Business | USD 49,90 | USD 499 | 15 | 10.000 | 5.000 | 25 |

> ⚠️ Estos valores son **hipótesis** cargadas en la migración de referencia. Antes de publicarlos hay que completar el estudio de mercado (competidores de microfinanzas en Nicaragua y Centroamérica, precios por usuario y por tamaño de cartera, límites de almacenamiento y pruebas gratuitas) y ajustarlos desde el panel.
>
> Comparación con precios públicos verificados (2026-11-28): [PRICING-RESEARCH.md](./PRICING-RESEARCH.md).
>
> Detalle de planes, límites, módulos y flujo de pago: [PLANES-Y-MODULOS.md](./PLANES-Y-MODULOS.md).
>
> Cobros automáticos con tarjeta y verificación de la API de LAFISE: [PAGOS-LAFISE.md](./PAGOS-LAFISE.md).

### Motor de límites

`src/worker/services/limits.ts`:

1. Lee el plan vigente y sus límites desde D1.
2. Calcula el consumo real: miembros activos/invitados, clientes no borrados, préstamos activos, cobradores, MB de documentos.
3. Antes de escribir (crear cliente, préstamo, invitar usuario, subir archivo) compara `consumo + incremento` contra el límite.
4. Si se supera, responde **402** con `code: plan_limit_reached` y detalles (`metric`, `limit`, `current`, `planKey`). El cliente muestra el mensaje y el enlace a suscripción.
5. Los límites con valor `-1` o ausentes se consideran ilimitados.

El frontend muestra barras de uso en `/app/suscripcion` y la selección de planes por defecto (stock) con la comparativa completa en `/app/planes`; la decisión siempre es del backend. El botón **Adelantar pago** de la suscripción actual crea una solicitud de pago pendiente (visible en **Admin → Pagos → Pagos por verificar**) y abre WhatsApp para coordinar el pago; el administrador confirma el pago para extender el período.

### Ciclo de vida

```
trialing ──(pago confirmado)──► active ──(fin de período)──► expired
    │                              │
    └──(cancelación)──► canceled ◄─┘
```

- **Gratis**: se activa una sola vez por organización (`free_plan_used_at`), por `trial_days` (15 por defecto). Al terminar no se puede volver a seleccionar: solo queda solicitar un plan de pago.
- **Activa**: período vigente pagado.
- **Pago pendiente**: reservado para recordatorios de renovación.
- **Cancelada**: no renueva; conserva acceso hasta el fin del período pagado.
- **Expirada**: modo de solo lectura; los datos no se eliminan. Se aplica período de gracia configurable antes de marcar expirada.

`assertSubscriptionWritable` bloquea la creación de clientes, préstamos y pagos cuando la suscripción está `expired` o `canceled`.

### Activación de un plan de pago

Regla innegociable: **el frontend nunca activa un plan de pago**.

1. La organización envía una solicitud (`POST /api/subscriptions/request`). Se guarda en `subscription_requests` con estado `pending` y el plan actual no cambia. Desde `/app/planes` el plan stock se elige en un modal que muestra el mensaje prellenado (con los datos del solicitante) y los datos para pagar por Billetera Móvil o LAFISE; al enviar se abre WhatsApp.
2. El administrador de plataforma verifica el pago fuera del sistema (transferencia o comprobante) y revisa la cola en `/admin/solicitudes`.
3. Al aprobar (`POST /api/admin/subscription-requests/:id/approve`) se activa el plan por el ciclo solicitado, se emite la factura como pagada y se registra el evento y la auditoría.
4. Al rechazar (`POST /api/admin/subscription-requests/:id/reject`) la solicitud se cierra con motivo y la organización puede enviar otra cuando regularice el pago.
5. Para un proveedor automático sigue disponible el webhook firmado (`POST /api/webhooks/billing/:provider`).

### Webhook

#### Contrato

```http
POST /api/webhooks/billing/{provider}
Content-Type: application/json
x-credibas-signature: <hex HMAC-SHA256 del cuerpo crudo>

{
  "event": "payment.succeeded",
  "providerRef": "unique-id-from-provider",
  "orgId": "org_...",
  "invoiceId": "inv_...",
  "amountCents": 2490,
  "currency": "USD"
}
```

#### Reglas

- Firma obligatoria: HMAC-SHA256 con `BILLING_WEBHOOK_SECRET`, comparación con `crypto.subtle.verify`.
- Idempotencia: `UNIQUE(provider, provider_ref)`. Un reintento devuelve `{ ok: true, duplicated: true }` sin duplicar efectos.
- Solo `payment.succeeded` activa; otros eventos se ignoran con `{ ok: true, ignored: true }`.
- Sin secreto configurado, el endpoint responde 503 (no abierto por defecto).
- El monto se toma del payload verificado o de la factura; nunca de un query param.

### Interfaz de proveedor

El diseño está desacoplado: `PAYMENTS_PROVIDER` selecciona el adaptador. Para integrar un proveedor hay que implementar:

1. `createCheckout({ orgId, invoiceId, amountCents, currency })` → URL o instrucciones de pago.
2. `verifyWebhook(rawBody, headers)` → evento normalizado.
3. `refund(paymentRef, amountCents)` si el proveedor lo permite.
4. Mapear estados del proveedor a `pending | confirmed | failed | refunded`.

Mientras no exista proveedor, opera el flujo manual: el cliente transfiere, adjunta comprobante y un administrador confirma.

### Proveedores y Nicaragua (verificación pendiente)

El requisito del proyecto es no asumir disponibilidad. Antes de elegir proveedor hay que verificar en las páginas oficiales:

| Proveedor | Qué verificar | Estado |
| --- | --- | --- |
| Stripe | Países soportados para cuentas de empresa y requisitos de residencia/entidad | **No verificado** |
| PayPal | Recepción de pagos comerciales para cuentas en Nicaragua y retiros | **No verificado** |
| Mercado Pago | Disponibilidad de cuenta vendedor en Nicaragua y suscripciones | **No verificado** |
| BAC Credomatic / Banpro / Lafise | Pasarela para comercios, requisitos y webhooks | **No verificado** |
| Kushki / Payway / Pagadito | Cobertura en Nicaragua, recurrencia y webhooks | **No verificado** |

Recomendación: iniciar con **transferencia + confirmación administrativa** (ya implementado), validar la demanda y luego integrar el proveedor que realmente acepte la operación.

### Límites y cancelación

- No se eliminan datos al expirar. Se bloquea la escritura y se permite consultar/exportar según la política.
- El período de gracia se configura por plan (`grace_days`).
- Al aprobarse un cambio de plan, los límites se recalculan de inmediato; nunca se borra información.
- El historial de facturación queda disponible para la organización.

---

<!-- Fuente original: docs/SUSCRIPCIONES-MODULARES-DIAGNOSTICO.md -->

## Suscripciones modulares · Diagnóstico y plan

> Etapa 1 del brief de suscripciones modulares. Fecha: **2026-11-28**.
> Alcance: estado real del código, tablas reutilizables, brechas y plan por etapas.
> No se modificó código en esta etapa.

### 1. Resumen ejecutivo

Credibas ya tiene una base sólida: planes y límites en base de datos, una suscripción por organización, solicitudes con aprobación administrativa, facturas, pagos manuales, webhook firmado e idempotente, aislamiento multiempresa y un motor de límites centralizado con error `402 plan_limit_reached`.

Lo que falta para el modelo **plan base + módulos + complementos + precio dinámico** es:

1. Catálogo de módulos con dependencias y módulos incluidos por plan.
2. Complementos de capacidad con topes por plan.
3. Motor de precios centralizado (hoy el precio es el del plan, sin desglose).
4. Facturas con ítems y fotografía de la configuración.
5. Configurador de suscripción en la app.
6. Prorrateo y política de cambios.
7. Estados `pending` y `grace_period` explícitos.
8. Enforcement real de `exports_per_month` y `history_days` (hoy solo son etiquetas).
9. Pasarela de pagos (hoy solo manual).

**Recomendación:** extender lo existente, no reescribir. `plans` y `plan_limits` siguen siendo la fuente de verdad.

### 2. Inventario actual

#### Tablas que se reutilizan

| Tabla | Rol actual | Decisión |
| --- | --- | --- |
| `plans` | Precio mensual/anual, prueba, gracia, visibilidad, features | **Se mantiene** como plan base |
| `plan_limits` | Límites por plan (8 métricas) | **Se mantiene**; los add-ons se suman encima |
| `subscriptions` | Una por organización, ciclo y período | **Se extiende** con `base_price_cents` y configuración |
| `subscription_usage` | Consumo por métrica | Se mantiene |
| `subscription_events` | Bitácora de cambios | Se mantiene; se añaden tipos |
| `subscription_requests` | Solicitudes de plan con aprobación | **Se reutiliza** para módulos y add-ons |
| `invoices` | Factura con `amount_cents` total | **Se extiende** con subtotal, descuento, impuesto e ítems |
| `billing_payments` | Pago manual/proveedor, único por `(provider, provider_ref)` | Se mantiene |
| `audit_logs` | Auditoría | Se mantiene |
| `organizations.free_plan_used_at` | Plan gratis de una sola vez | Se mantiene |

#### Tablas que **no existen** y el brief propone

`modules`, `module_features`, `plan_modules`, `module_dependencies`, `subscription_modules`, `addons`, `plan_addons`, `subscription_addons`, `subscription_change_history`, `invoice_items`, `payment_methods`, `payment_webhook_events`.

Conclusión: no hay duplicados que evitar; hay que crearlas.

### 3. Estado por área

| Requisito del brief | Estado hoy | Detalle |
| --- | --- | --- |
| Planes base y precios | ✅ | 4 planes: Gratis $0 (una vez, 15 d), Starter $9.90/$99, Professional $24.90/$249, Business $49.90/$499 |
| Límites validados en backend | ⚠️ parcial | Se aplican 6 de 8: usuarios, clientes, préstamos, cobradores, almacenamiento y sucursales (siempre 0 porque no existe la entidad). **`exports_per_month` y `history_days` no se validan** |
| Catálogo de módulos | ❌ | No existen. El acceso se controla con permisos RBAC, no por módulo contratado |
| Dependencias entre módulos | ❌ | No existen |
| Add-ons de capacidad | ❌ | No existen; los límites solo cambian al cambiar de plan |
| Motor de precios centralizado | ❌ | El importe se toma del plan (`amount = plan.price_*`) en la aprobación y en la confirmación de pago. Sin descuentos, prorrateo ni desglose |
| Configurador de suscripción | ❌ | Solo hay solicitud de plan y activación del plan gratis |
| Cambios ascendentes/descendentes | ⚠️ | Aprobación manual. No se valida si el uso actual excede el nuevo plan antes de aplicar |
| Prorrateo | ❌ | El período se reinicia al aprobar (`now → now + 30/365 días`); no hay crédito por días no usados |
| Estados | ⚠️ | `trialing`, `active`, `past_due`, `canceled`, `expired`. Faltan `pending` y `grace_period`; la tolerancia de 3 días es solo texto en la UI |
| Facturación detallada | ❌ | `invoices` solo guarda `amount_cents`; sin ítems, impuestos ni fotografía de módulos |
| Pagos manuales | ✅ | Solicitud → pendiente → aprobación → factura pagada + evento + auditoría |
| Pagos automáticos | ⚠️ | Webhook HMAC e idempotencia por `provider_ref`; sin pasarela, tarjetas ni renovación automática |
| Métodos de pago guardados | ❌ | No existe `payment_methods` |
| Roles personalizados | ❌ | Cinco roles fijos: owner, admin, supervisor, collector, viewer |
| Sucursales | ❌ | El límite existe, pero no hay tabla, UI ni asignación de datos a sucursal |
| Notificaciones / automatización | ⚠️ | Tabla `notifications`, jobs de correo y job de expiración; falta verificar recordatorios de renovación |
| Aislamiento multiempresa | ✅ | `org_id` en todas las consultas y pruebas de aislamiento |
| Administración del catálogo | ⚠️ | `/admin/planes` permite CRUD de planes y límites; no hay módulos ni add-ons |

### 4. Brechas que afectan la promesa comercial

Antes de vender módulos hay que decidir qué existe de verdad:

- **Sucursales**: el plan Business promete 5 sucursales, pero no hay entidad `branches`. Implementarla implica tablas, UI, filtros por sucursal y migración de datos.
- **Roles personalizados**: los roles son fijos; crear roles por organización es un módulo aparte.
- **Automatización**: existen notificaciones y jobs, pero no un módulo configurable de recordatorios.
- **Exportaciones e historial**: se muestran en el uso del plan, pero no se bloquean al superar el límite.

### 5. Modelo de datos propuesto

#### 5.1 Catálogo

```sql
modules (id, key, name, description, price_monthly_cents, price_yearly_cents,
         currency, is_core, is_active, sort_order, features_json, created_at, updated_at)

module_dependencies (module_id, depends_on_module_id, PRIMARY KEY (module_id, depends_on_module_id))

plan_modules (plan_id, module_id, included, PRIMARY KEY (plan_id, module_id))

addons (id, key, name, description, metric, unit_amount, unit_label,
        price_monthly_cents, price_yearly_cents, currency, is_active, sort_order)

plan_addons (plan_id, addon_id, max_quantity, PRIMARY KEY (plan_id, addon_id))
```

#### 5.2 Contratación por organización

```sql
subscription_modules (id, subscription_id, module_id, status, activated_at, ends_at,
                      price_snapshot_cents, created_at,
                      UNIQUE (subscription_id, module_id))

subscription_addons (id, subscription_id, addon_id, quantity, price_snapshot_cents,
                     activated_at, ends_at,
                     UNIQUE (subscription_id, addon_id))

subscription_change_history (id, subscription_id, kind, before_json, after_json,
                             actor_user_id, created_at)
```

#### 5.3 Facturación

```sql
invoice_items (id, invoice_id, kind, ref_id, description, quantity,
               unit_price_cents, total_cents)

payment_methods (id, org_id, provider, token_ref, brand, last4, exp_month, exp_year,
                 is_default, created_at)

payment_webhook_events (id, provider, event_id, payload_json, processed_at,
                        UNIQUE (provider, event_id))
```

#### 5.4 Cambios sobre tablas existentes

- `invoices`: añadir `subtotal_cents`, `discount_cents`, `tax_cents`, `config_snapshot_json`.
- `subscriptions`: añadir `base_price_cents` y `grace_ends_at`.
- `subscription_requests`: añadir `kind` (`plan` | `module` | `addon` | `config`) y `config_json`.

Todas las FKs con `ON DELETE CASCADE` donde corresponda, índices por `org_id`/`subscription_id` y un índice único parcial para impedir dos módulos activos iguales.

### 6. Servicios propuestos

| Servicio | Responsabilidad |
| --- | --- |
| **PricingService** | Cálculo puro en centavos: plan + módulos opcionales + add-ons − descuentos. Mensual/anual y prorrateo. Única fuente del importe |
| **SubscriptionService** | Componer la configuración, validar dependencias y compatibilidad, aplicar cambios y guardar snapshots |
| **ModuleAccessService** | `canAccess(orgId, moduleKey)` para rutas y UI; responde `402 module_not_contracted` |
| **PlanLimitService** | Límites efectivos = `plan_limits` + `subscription_addons`; mantiene `402 plan_limit_reached` |
| **BillingService** | Facturas con ítems, fotografía de configuración y notas de crédito por prorrateo |
| **PaymentService** | Pagos manuales (actual) y webhooks idempotentes; sin datos de tarjeta |

### 7. Reglas del motor de precios

1. Todo en **centavos enteros**; nunca `float`.
2. El backend calcula; el frontend solo muestra.
3. `mensual = plan + Σ módulos opcionales + Σ add-ons`.
4. `anual = plan anual + Σ módulos anuales + Σ add-ons anuales`.
5. Descuento anual de dos meses (16.7 %) para plan y módulos; los add-ons se definen aparte.
6. Un módulo incluido en el plan no se cobra.
7. Dependencias satisfechas antes de cotizar.
8. Tope de add-ons por plan (`plan_addons.max_quantity`).
9. La factura guarda `invoice_items` y `config_snapshot_json`; los cambios futuros de catálogo no alteran facturas pasadas.
10. Prorrateo: definir política (ver decisiones).

### 8. Migración de clientes actuales

Orden propuesto, sin romper nada:

1. Crear tablas nuevas (sin tocar las existentes).
2. Sembrar módulos núcleo y `plan_modules` según lo que ya ofrece cada plan.
3. Para cada suscripción existente, insertar `subscription_modules` de los módulos incluidos, con `price_snapshot_cents = 0`.
4. Mantener `plan_id`, período, precios y límites intactos.
5. No tocar facturas ni solicitudes históricas; las nuevas facturas sí llevan ítems.
6. Añadir `grace_ends_at` calculado desde `grace_days`.
7. Rollback: las migraciones solo crean tablas/columnas; revertir es `DROP` de lo nuevo, sin pérdida de datos existentes.

### 9. Etapas de implementación

| Etapa | Entregable | Tamaño |
| --- | --- | --- |
| 1. Auditoría | Este documento | ✅ |
| 2. Catálogo | Migración de módulos, dependencias, plan_modules, addons y plan_addons + seed de módulos núcleo + admin `/admin/planes` con pestañas Módulos y Complementos | ✅ Hecho: 6 módulos, 6 complementos, `/admin/catalogo` |
| 3. Motor de precios | `PricingService` con pruebas unitarias (mensual/anual, incluidos, opcionales, addons, topes, dependencias) | ✅ Hecho: `quoteSubscription` + `GET /api/subscriptions/catalog` + `POST /api/subscriptions/quote` |
| 4. Suscripciones | `subscription_modules`, `subscription_addons`, `change_history`, validación de límites al bajar de plan, `grace_ends_at` | ✅ Hecho: configuración por organización + límites efectivos + admin API |
| 5. Interfaz | Configurador en `/app/suscripcion` con resumen de compra, precio anterior/nuevo, dependencias y confirmación | L |
| 6. Facturación y pagos | `invoice_items`, snapshot, prorrateo, `payment_methods`, `payment_webhook_events`, estados `pending` y `grace_period` | L |
| 7. Migración y pruebas | Backfill de suscripciones existentes, pruebas de aislamiento, documentación final | M |

### 10. Pruebas obligatorias

- Precio mensual y anual con 0, 1 y N módulos opcionales.
- Módulo incluido no se cobra; add-on no se duplica.
- Dependencia faltante bloquea la contratación.
- Tope de add-on por plan.
- Límites efectivos con add-ons.
- Cambio ascendente y descendente; negativa si el uso excede el nuevo plan.
- Cancelación conserva datos y revoca acceso al terminar el período.
- Factura histórica no cambia al cambiar el catálogo.
- Webhook duplicado no duplica factura ni activación.
- Aislamiento entre organizaciones.
- Migración: una suscripción existente conserva funcionalidades y precio.

### 11. Riesgos

- **Complejidad comercial**: el configurador debe explicar el total sin ambigüedad.
- **Prorrateo**: mal calculado genera reclamos; conviene empezar sin prorrateo (cambio al siguiente período).
- **Pasarela en Nicaragua**: no verificada; el flujo manual debe seguir siendo el principal.
- **Downgrade con exceso de uso**: definir si se bloquea el cambio o se permite con límites excedidos.
- **Promesas sin código**: sucursales y roles personalizados no existen.
- **Límites no aplicados**: `exports_per_month` y `history_days` necesitan enforcement antes de venderlos.

### 12. Decisiones pendientes

1. ¿Los módulos opcionales se cobran aparte o solo agrupan funcionalidades ya incluidas?
2. ¿Prorrateo al subir/bajar o cambios al inicio del siguiente período?
3. ¿Se implementan sucursales y roles personalizados, o se retiran de la promesa comercial?
4. ¿Qué módulos incluye el plan Gratis?
5. ¿Tope máximo de add-ons por plan (para no convertir un Starter en Business)?
6. ¿Pasarela objetivo o se mantiene solo pago manual por ahora?

### 13. Archivos clave

- `migrations/0001_core.sql`, `0002_seed.sql`, `0004_subscription_requests.sql`
- `src/worker/repositories/subscriptions.ts`, `admin.ts`, `organizations.ts`
- `src/worker/routes/subscriptions.ts`, `admin.ts`, `webhooks.ts`
- `src/worker/services/limits.ts`
- `src/shared/validation.ts`, `types.ts`, `rbac.ts`
- `src/client/modules/subscriptions/SubscriptionPage.tsx`
- `src/client/modules/admin/AdminPlansPage.tsx`, `AdminRequestsPage.tsx`
- `docs/SUBSCRIPTIONS.md`, `docs/PLANES-Y-MODULOS.md`, `docs/PRICING-RESEARCH.md`

---

<!-- Fuente original: docs/PRICING-RESEARCH.md -->

## Estudio de precios · Credibas

> Consulta: **2026-11-28**. Solo se registran precios **públicos** en la página oficial del proveedor.
> Si un proveedor no publica tarifas, se indica. No se incluyen estimaciones sin fuente.

### 1. Referencias globales (loan servicing / microfinanzas)

| Producto | Entrada | Medio | Alto | Modelo |
| --- | --- | --- | --- | --- |
| **LoanTabs** | Pro $9.99/mes anual ($12.99 mensual) | Corporate $19.99 ($24.99) | Enterprise $54.99 ($69.99) | Por plan; 30 días gratis; renueva a $16 / $33 / $75 (anual) o $19 / $39 / $89 (mensual) |
| **Loandisk** | Startup $59/mes (1 usuario, 2.000 préstamos) | Business $129 · Growth $179 | Enterprise $346 (ilimitado) | Por plan; API +$120/mes; respaldos descargables +$110/mes |
| **Lendbox** | Basic $25/mes anual ($29 mensual) | Business $89 ($99) · Growth $134 ($149) | Enterprise $185 (10 staff, 5 sucursales) | Por sucursales y personal; Enterprise $14/persona + $19/sucursal; 30 días gratis |

### 2. Referencias de Latinoamérica

| Producto | País / alcance | Precios públicos |
| --- | --- | --- |
| **Prestafolio** | LatAm, español | Gratis $0 (8 clientes, 4 préstamos) · Basic $10/mes ($100/año) · Gold $25/mes ($250/año) · Premium $50/mes ($500/año) |
| **PrestaLider (NeoX Sistemas)** | Nicaragua | C$ 918.66 · 1,839.16 · 2,759.66 · 3,680.16 al mes ≈ **$25 · $50 · $75 · $100** (1, 4, 7 y 12 agentes) al tipo de cambio 36.7 C$/USD |

### 3. Credibas frente al mercado

| Plan Credibas | Precio | Comparable directo | Posición |
| --- | --- | --- | --- |
| Starter | $9.90/mes · $99/año | Prestafolio Basic $10 · LoanTabs Pro $9.99–12.99 | **Alineado**; entra en el rango más bajo del mercado |
| Professional | $24.90/mes · $249/año | Prestafolio Gold $25 · PrestaLider BASIC ≈ $25 | **Alineado** con el tramo medio local |
| Business | $49.90/mes · $499/año | Prestafolio Premium $50 · PrestaLider BUSINESS ≈ $50 | **Alineado**; muy por debajo de Loandisk ($129) y Lendbox ($99) |

- El descuento anual de Credibas (~2 meses gratis, 16.7 %) coincide con el de Prestafolio ($100/$250/$500).
- Los tres precios actuales, que eran una hipótesis, quedan **respaldados por comparables públicos** de LatAm.
- El plan gratis de Credibas dura 14 días; el mercado usa 30 días de prueba (LoanTabs, Lendbox) o *freemium* permanente (Prestafolio: 8 clientes / 4 préstamos).

### 4. Recomendación

1. **Mantener** Starter $9.90, Professional $24.90 y Business $49.90: están en línea con Prestafolio y PrestaLider.
2. **No subir Business** hasta añadir sucursales/API; hoy es el plan con más margen frente a Loandisk/Lendbox.
3. **Prueba gratis**: evaluar 30 días, como el resto del mercado, o un *freemium* limitado.
4. **Cobro por usuarios** ya está en los límites del plan; el mercado global cobra por sucursal/personal, así que conviene mantener el híbrido actual (precio por plan + límites).
5. Revisar en 6 meses: LoanTabs usa precios promocionales con renovación más alta ($9.99 → $16), lo que puede distorsionar la comparación de entrada.

### 5. Limitaciones

- No se verificaron salarios ni número de MIPYMES en Nicaragua; el indicador local usado es el precio de un competidor que opera en el país.
- Controla+ (México) y Bryt publican precios solo por calculadora o formulario, sin tarifa visible.
- Los precios pueden cambiar; este documento registra la fecha de consulta.

### 6. Fuentes

1. LoanTabs — https://www.loantabs.com/pricing/ (2026-11-28)
2. Loandisk — https://www.loandisk.com/pricing.html (2026-11-28)
3. Lendbox — https://lendbox.io/en/pricing (2026-11-28)
4. Prestafolio — https://www.prestafolio.com/es/precios (2026-11-28)
5. PrestaLider (NeoX Sistemas, Nicaragua) — https://www.neoxsistemas.com/ni/prestalider (2026-11-28)

---

<!-- Fuente original: docs/BRAND-IDENTITY.md -->

## Identidad visual y metadatos

Cómo Credibas construye favicons, imagen social, SEO técnico y el modo oro a partir de un único logo.

> **Requisito:** el proyecto debe tener `LOGO.png` en la raíz. El sistema no inventa ni dibuja un logo: lo deriva, lo recorta y lo publica en todos los tamaños.

---

### 1. Punto de partida: un solo logo

`LOGO.png` (2000×2000) contiene el monograma dorado sobre fondo `#17211F`. El script lo procesa una vez y genera todo lo demás:

- Detecta el fondo y extrae el monograma con **transparencia real** (canal alfa por distancia de color), conservando los bordes suavizados.
- Recorta el espacio vacío y centra el símbolo en lienzos cuadrados.
- Compone la imagen social 1200×630 usando el mismo monograma.

Si cambias el logo, vuelve a ejecutar:

```bash
node scripts/generate-brand-assets.mjs
```

El comando **falla con un mensaje claro** si `LOGO.png` no existe. No hay placeholders genéricos.

La portada tiene su propia composición social (`public/og/inicio.png`): monograma y wordmark grandes, titular y la misma paleta clara del resto de `/og`. Se regenera con `npm run assets:og:inicio`, que reutiliza `public/brand/logo-mark.png`; si cambia la imagen, sube `?v=` en `index.html` y `src/shared/seo-routes.mjs` para refrescar la caché de las redes.

---

### 2. Archivos generados

| Archivo | Tamaño | Para qué |
| --- | --- | --- |
| `public/favicon.ico` | 16, 32 y 48 px | Pestañas y accesos en Windows, Chrome, Edge, Firefox |
| `public/favicon.svg` | 64×64 | Navegadores modernos que prefieren SVG |
| `public/favicon-16x16.png` | 16×16 | Pestañas de alta densidad |
| `public/favicon-32x32.png` | 32×32 | Pestañas estándar |
| `public/apple-touch-icon.png` | 180×180 | iOS y Safari (icono al añadir a inicio) |
| `public/android-chrome-192x192.png` | 192×192 | Android / PWA |
| `public/android-chrome-512x512.png` | 512×512 | Android / splash / instalación |
| `public/android-chrome-maskable-512x512.png` | 512×512 | Android con máscara (contenido dentro de la zona segura) |
| `public/og-image.png` | 1200×630 | Open Graph, Twitter/X, WhatsApp, LinkedIn, Telegram, Discord |
| `public/og/inicio.png` | 1200×630 | Vista previa social de la portada, con la marca en primer plano |
| `public/brand/logo-mark.png` | 1200 px de ancho | Monograma transparente para la interfaz |
| `public/brand/logo-mark.webp` | 1200 px | Variante moderna |
| `public/brand/logo-tile.png` | 512×512 | Icono cuadrado con fondo de marca |
| `public/site.webmanifest` | — | Nombre, colores, iconos y atajos de la PWA |
| `public/browserconfig.xml` | — | Mosaicos de Windows/Edge |
| `public/sitemap.xml` | — | Generado en cada build |

Todos viven en `public/`, por lo que se sirven públicamente en la raíz del dominio.

---

### 3. Metadatos: HTML inicial, no JavaScript

Los rastreadores de WhatsApp, Facebook, Instagram, Messenger, LinkedIn, Telegram, Discord y X **no ejecutan JavaScript**. Por eso los metadatos no dependen de React.

La solución tiene tres piezas:

```
src/shared/seo-routes.mjs      ← única fuente de verdad (título, descripción, JSON-LD)
        │
        ├── scripts/vite-plugin-seo.mjs   → genera un HTML por ruta en el build
        └── src/client/lib/seo.ts         → mantiene los tags al navegar en la SPA
```

#### 3.1 Build: un HTML por ruta

`index.html` contiene un bloque delimitado:

```html
<!--seo-->
  … título, descripción, canonical, Open Graph, Twitter y JSON-LD …
<!--/seo-->
```

Al compilar, el plugin copia `index.html` y reemplaza ese bloque con los datos de cada ruta pública. El resultado queda como:

```
dist/client/index.html          → /
dist/client/precios.html        → /precios
dist/client/funcionalidades.html→ /funcionalidades
dist/client/contacto.html       → /contacto
…
```

El host sirve `/precios` directamente desde `precios.html` sin ejecutar la SPA. El HTML incluye:

- `<title>` y `<meta name="description">` propios.
- `<link rel="canonical">` absoluto.
- `robots` con `index, follow` o `noindex, nofollow`.
- Open Graph completo (`og:title`, `og:description`, `og:image`, `og:url`, `og:type`, `og:site_name`, `og:locale`, dimensiones y `secure_url`).
- Twitter Card `summary_large_image`.
- JSON-LD (`Organization`, `WebSite`, `WebPage`, `BreadcrumbList`, `SoftwareApplication` y `FAQPage` donde corresponde).

La SPA hidrata sobre ese mismo documento: no hay dos versiones del sitio.

#### 3.2 Navegación: la SPA mantiene coherencia

`SeoManager` escucha la ruta y actualiza los mismos tags. Si el usuario entra directo a `/precios` o navega desde el inicio, el título, canonical, OG y JSON-LD quedan correctos. Las rutas privadas (`/app/*`, `/admin/*`) se marcan `noindex, nofollow`.

#### 3.3 URL absolutas

Todas las imágenes sociales se publican con HTTPS absoluto:

```html
<meta property="og:image" content="https://credibas.app/og-image.png" />
```

Nunca se usa `og:image` relativo: WhatsApp y LinkedIn lo ignoran.

El dominio se define **una sola vez**:

```js
// src/shared/seo-routes.mjs
export const SITE_URL = 'https://credibas.app';
```

Al cambiarlo, actualiza también `public/robots.txt` y reconstruye.

---

### 4. Rutas con metadatos propios

| Ruta | Indexable | Título |
| --- | --- | --- |
| `/` | Sí | Credibas — Controla tus créditos. Domina tus finanzas. |
| `/funcionalidades` | Sí | Funcionalidades — Credibas |
| `/precios` | Sí | Planes y precios — Credibas |
| `/contacto` | Sí | Contacto — Credibas |
| `/terminos` | Sí | Términos de servicio — Credibas |
| `/privacidad` | Sí | Política de privacidad — Credibas |
| `/login`, `/registro`, `/recuperar-contrasena`, `/restablecer-contrasena`, `/verificar-correo`, `/invitacion` | No | Título propio, `noindex` |
| `/app/*`, `/admin/*` | No | `noindex` + `X-Robots-Tag` |

El `sitemap.xml` incluye solo las seis rutas indexables, con `lastmod`, `changefreq` y `priority`.

**Para añadir una página:** agrega una entrada en `PUBLIC_ROUTES` con `path`, `title`, `description`, `priority`, `changeFrequency` y `schema`. El plugin y la SPA la toman automáticamente.

---

### 5. Structured data

- **Organization**: nombre, URL y logo absoluto.
- **WebSite**: idioma `es-NI` y publisher.
- **WebPage**: una por ruta, con imagen principal.
- **BreadcrumbList**: inicio → página.
- **SoftwareApplication**: categoría `BusinessApplication`, sistema `Web`.
- **FAQPage**: solo en la portada, con las preguntas reales del sitio.
- **AggregateOffer** en precios (`9.90–49.90 USD`).

Los datos describen lo que la página realmente muestra; no se inventan valoraciones ni reseñas.

---

### 6. Compatibilidad

| Plataforma | Qué consume | Resultado |
| --- | --- | --- |
| WhatsApp | OG (HTML inicial) | Tarjeta con imagen 1200×630 |
| Facebook / Messenger | OG | Imagen, título y descripción |
| Instagram (enlace en bio/stories) | OG | Vista previa estándar |
| LinkedIn | OG | `summary_large_image` |
| Telegram | OG | Vista previa con imagen |
| Discord | OG | Embed con imagen |
| X | Twitter Card | `summary_large_image` |
| Chrome / Edge / Firefox | favicon.ico + SVG + PNG | Icono nítido en cada densidad |
| Safari / iOS | apple-touch-icon | Icono al añadir a pantalla de inicio |
| Android | manifest + 192/512 + maskable | Instalación PWA correcta |

---

### 7. Tema claro (oro) predeterminado

La presentación principal de Credibas es clara, corporativa y con dorado. El modo oscuro queda disponible como preferencia opcional:

| Token | Valor |
| --- | --- |
| Dorado de marca (acento) | `#D4AF37` |
| Dorado de relleno (hover) | `#C9A227` |
| Negro verdoso (texto) | `#17211F` |
| Fondo claro verdoso | `#F2F6EF` |
| Dorado de texto (contraste) | `#7A5E12` |

El tema se aplica con `data-theme="gold"` en `<html>` (es el valor por defecto). **No cambia datos ni permisos**: es solo presentación.

#### Temas disponibles

- **Claro (predeterminado)**: `gold`, paleta dorada sobre fondo claro (`#D4AF37`, `#17211F`, `#F2F6EF`).
- **Verde**: `green` (sin atributo `data-theme`; antes se guardaba como `dark`), paleta verde sobre fondo oscuro (`#35D6A0`, `#16211F`, `#1B2725`).
- **Oscuro (gris)**: `gray`, superficies grises neutras con el acento dorado base (`#D4AF37`, `#18181B`, `#27272A`).

#### Cómo cambiar de tema

- **Menú de cuenta** (arriba a la derecha) → «Volver al modo Verde» / «Modo Verde» / «Probar modo oro».
- **Configuración → Apariencia** → «Claro (predeterminado)», «Verde» u «Oscuro (gris)».

El tema elegido se guarda en `localStorage` (`credibas-theme-v2`, valores `gold`, `green` o `gray`; el valor antiguo `dark` se interpreta como `green`) y se aplica antes del primer pintado con `public/theme-init.js`, evitando el destello de tema.

También puedes cambiarlo desde la consola:

```js
document.documentElement.removeAttribute('data-theme');
localStorage.setItem('credibas-theme-v2', 'green');
```

Para el modo gris:

```js
document.documentElement.setAttribute('data-theme', 'gray');
localStorage.setItem('credibas-theme-v2', 'gray');
```

Para volver al claro:

```js
document.documentElement.setAttribute('data-theme', 'gold');
localStorage.setItem('credibas-theme-v2', 'gold');
```

#### Cómo está construido

Los colores translúcidos usan canales RGB (`--ink-rgb`, `--accent-rgb`, `--surface-rgb`, `--bg-rgb`), de modo que un solo bloque de variables cambia toda la interfaz. El bloque `html[data-theme='gray']` en `base.css` define la paleta gris neutra; `html[data-theme='gold']` define el tema claro y los tokens raíz definen el modo Verde.

---

### 8. Verificación

```bash
npm run build
```

Comprueba en `dist/client/`:

1. `index.html`, `precios.html`, … tienen `<title>`, `canonical`, `og:image` absoluto y JSON-LD.
2. `sitemap.xml` contiene solo las rutas indexables.
3. `og-image.png` mide 1200×630.
4. `favicon.ico` abre en el explorador.
5. `site.webmanifest` referencia iconos existentes.

En producción, valida con:

- [Facebook Sharing Debugger](https://developers.facebook.com/tools/debug/)
- [LinkedIn Post Inspector](https://www.linkedin.com/post-inspector/)
- [X Card Validator](https://cards-dev.twitter.com/validator)
- [Google Rich Results Test](https://search.google.com/test/rich-results)

Si cambias el dominio, actualiza `SITE_URL`, `public/robots.txt` y vuelve a desplegar. Los rastreadores pueden cachear la vista previa: usa el depurador de cada red para refrescarla.

---

<!-- Fuente original: docs/UI-PADDINGS-Y-TIPOGRAFIA.md -->

## Paddings y tipografía de la app

Guía de referencia tomada de la vista **Panel general** (`/app`). Define los paddings de
contenedores y la escala de tamaños de letra que deben cumplir las demás vistas del área
privada (clientes, préstamos, simulador, cuotas, pagos, cobros, caja, reportes,
configuración, suscripción y fichas de detalle).

La raíz tipográfica del proyecto es `15px` (`html { font-size: 93.75% }` en
`src/client/styles/base.css`), así que **1rem = 15px**. Por eso las medidas se escriben en
`rem` con tres decimales: el valor en px es el entero de referencia.

### Escala de tamaños de letra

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

### Escala de paddings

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
| `.plan-choice` (fila de la lista de planes) | `0.4rem 0.55rem` (en 1 fila `0.35rem 0.6rem`) | 6.4px / 8.8px |
| `.client-detail-card` | `var(--pad-sm) var(--pad-md)` | 10px / 12px |
| `.dashboard-stack`, `.dashboard-grid`, `.card-header`, `.chart-with-panel`, `.chart-main` | `0` | 0 |

Las medidas grandes de layout (`.empty`, `.app-content`, secciones de la landing)
siguen usando los tokens `--space-*`.

### Tablas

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
  filas por página: **10, 15, 20, 50 y 100** (por defecto 15). Al cambiar el tamaño se
  vuelve a la página 1. El contenedor `.table-wrap` es flex en columna y la barra
  `.pagination` se ancla al fondo (`margin-top: auto`); las vistas de listado ocupan
  toda la altura disponible para que la barra no suba cuando hay pocos datos.
- Todas las vistas comparten el mismo contenedor y CSS global (`.table-wrap`, `.table`,
  `.pagination`); no hay clases de tabla por vista. La barra `.pagination` es
  `position: sticky; left: 0` para quedar fija cuando la tabla se desplaza en horizontal.
- `.pagination` es siempre de **una sola línea** (`flex-wrap: nowrap`) y se adapta a su
  propio ancho con `container-type: inline-size` (no al del viewport): por debajo de
  `620px` los botones Anterior/Siguiente pasan a ser solo flechas (`.pagination-button-label`
  oculto), por debajo de `420px` se oculta "Mostrar" y el sustantivo del resumen, y por
  debajo de `340px` también "por página"; el resumen incluye el total
  (`1 - 15 de 22 préstamos`) y se recorta con elipsis si aún no cabe. En escritorio la
  barra usa `padding: 0.3rem var(--space-4)` (~`37px` de alto: lo marca el botón
  `.btn-sm` de `27px`, con `--table-pagination-height: 38px`), y en `.card-table` y en
  móvil (`≤640px`) usa `padding: 4px 6px` y `gap: 0.35rem` para ganar altura.
- El contenedor `.table-wrap` nunca se encoge: su `min-height` equivale siempre a
  **15 filas + cabecera + paginación** (~`550px`), aunque haya menos datos o esté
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
  padding lateral e inferior de `.card` (la tabla y la paginación llegan a los bordes) y
  deja el inset horizontal solo en la cabecera y en el contenido intermedio (p. ej.
  `.progress`). La tarjeta no recorta (`overflow: visible`) para que los menús de la
  cabecera (p. ej. el selector de columnas) puedan sobresalir por debajo; las esquinas
  inferiores las conserva el propio `.table-wrap` (`border-radius` inferior, salvo en
  `.card-upcoming` y `.card-payments`, que llevan padding de tarjeta). El botón
  informativo (`.field-hint-wrap`) no recibe ese inset: su posición la fija la tarjeta
  (esquina superior derecha en `.subscription-card`). Dentro de `.card-table` la barra
  `.pagination` usa el padding compacto `4px 6px` y una sola línea. Se usa en
  `.card-upcoming`, `.card-payments`, la tarjeta «Historial de facturación» de
  Suscripción, la tabla **Equipo** de Configuración y la tarjeta «Calendario de cuotas»
  del detalle de préstamo.
- `.card > .table-wrap` usa `overscroll-behavior: auto`: el `contain` general de
  `.table-wrap` (pensado para listados que sí scrollean) bloqueaba la rueda del mouse
  sobre tablas sin scroll propio dentro de tarjetas en páginas largas (p. ej. Roles).
- `.card-table--fill` en `.app-content`: la tarjeta ocupa el alto disponible (`flex:
  1 1 auto` en columna) y su `.table-wrap` scrollea internamente (`flex: 1; min-height:
  0`) con cabecera fija y `.pagination` siempre visible. Se aplica en «Equipo» y
  «Auditoría» de Configuración.
- `.stack` fija `grid-template-columns: minmax(0, 1fr)` para que sus tarjetas nunca
  se ensanchen por el `min-content` de una rejilla interna (p. ej. un `.summary-strip`
  dentro de una tarjeta) y no aparezca scroll horizontal en móvil.
- `.cards-grid`: rejilla general de tarjetas de contenido (2 columnas iguales de
  `min. 340px` en escritorio, 1 en móvil, `align-items: stretch` para igualar alturas
  por fila); se usa en Reportes.
- `.legend--row`: variante horizontal de `.legend` para gráficos de barras;
  `.legend-swatch-accent` / `.legend-swatch-muted` dan el color de las series sin
  estilos inline.
- **Caja** y **Reportes** siguen el mismo esquema que las vistas de listado y
  Suscripción: barra superior `.toolbar.toolbar--records` con las acciones
  (`.toolbar-end`), resumen en una `.card` con `.summary-strip--plain
  --compact` (`.stat` / `.stat-label` / `.stat-value` / `.stat-meta`), y tablas
  dentro de tarjetas `card card-table` con `.card-header` (título + `FieldHint` +
  `ColumnSelector`), `.table-wrap`, `.table` y `Pagination`. Nada de `dashboard-grid`,
  `kpi-grid` ni colores inline (se usan `.text-accent`, `.text-danger`,
  `Badge` y `.progress`).

### Modales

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

### Excepciones responsive (se mantienen)

- **Scroll en todas las vistas**: `.app-main` mide `100dvh` con `overflow: hidden` y la
  topbar no se encoge (`flex-shrink: 0`), así que el único contenedor con scroll es
  `main.app-content` (`flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain`).
  El contenido nunca pasa por detrás de la topbar. Las vistas `data-fill` (panel y
  clientes) conservan su scroll interno propio.
- **Barras de herramientas (≥641px)**: buscador, selects, segmented (`radio`) y botones
  (Columnas, Exportar, Filtros, Nuevo/Agregar) usan la escala de la tabla: `12px` de
  texto y `30px` de alto; las pestañas del segmented miden `24px` (caja de `30px`).
  Las barras usan `container-type: inline-size` y se reparten en **1, 2 o 3 filas** según
  el ancho de la propia barra (≥1002px / 561-1001px / ≤560px; Pagos necesita ≥1102px
  para caber en una fila): el buscador absorbe el espacio libre y el segmented reparte
  sus pestañas. En **2 filas** (561-1001px) los filtros (segmented, selects, fechas)
  llenan la primera fila estirados y en la segunda va el buscador (que crece) junto a
  las acciones (Filtros, Columnas, Exportar, Nuevo) **a su ancho natural**, alineadas a
  la derecha; así no quedan huecos al cambiar la resolución. El salto de fila lo fuerza
  un pseudo-elemento de base 100% (`.toolbar--records:has(> .search)::before`). Con
  pocos controles la barra puede quedar en una sola fila (p. ej. Cobros, sin buscador).
  En **3 filas** (≤560px) y en móvil (≤640px de viewport) las acciones sí ocupan la fila
  completa y se reparten en columnas iguales. **Pagos** (buscador, dos selects y dos
  fechas) mantiene el reparto en 2 filas hasta 1100px de barra. En móvil se mantienen
  los tamaños táctiles (`34px` / `38px`).
- En **Cuotas** y **Pagos** las acciones (Columnas, Vencen hoy, Exportar, Registrar pago)
  viven dentro de la propia barra (`.toolbar-end`), no en un `PageHeader` aparte, para que
  todas las piezas se repartan juntas.
- **Cuotas – fechas de la barra**: las dos fechas (`.toolbar--installments > .field`)
  se mantienen compactas en `108px` solo cuando la barra tiene `≥561px` (1 o 2 filas: así
  caben en una fila en escritorio y dejan que el segmented llene la primera fila en 2
  filas). En **3 filas** (`≤560px` de barra) se comportan como cualquier `.field`
  (`flex: 1 1 140px`, input al `100%`) y se reparten la fila entre las dos, sin dejar
  hueco. La regla se declara una sola vez (`@container (min-width: 561px)`), no duplicada
  en `@media (max-width: 1120px)`.
- **Clases de controles**: todo `input`, `select`, `textarea` y `button`/`Button` usa
  solo clases generales del sistema (`components.css` / `base.css` / `layout.css`):
  `.input`, `.select`, `.textarea`, `.btn` + `.btn-primary|secondary|ghost|danger|info|icon-view|icon-reverse|sm|lg|block`,
  `.icon-button` (+ `.icon-button-danger`), `.tab`, `.menu-item`, `.link`, `.cell-button`.
  No se permiten clases personalizadas por vista o por acción (regla 0.2); los ajustes por
  contexto se hacen con selectores de contenedor (p. ej. `.plan-option > .input`,
  `.document-item > .icon-button`, `.phone-field > .select`, `.toolbar--installments > .field`)
  o atributos semánticos (`.input[autocomplete='one-time-code']`). Excepción: el panel
  general (dashboard) conserva sus clases propias de gráficas y tarjetas.
- **Planes – cabecera**: el título y la periodicidad comparten fila (`.plans-page .plan-header`:
  `Elige tu plan` + etiqueta `Periodicidad` + segmented compacto de 200px con pestañas de
  24px, caja de 30px). El segmented queda después del título (no a la derecha, donde vive
  el botón informativo `.field-hint-wrap`) y la cabecera reserva `padding-right: 1.75rem`.
  Si no cabe, el campo de periodicidad baja a la siguiente línea.
- **Planes – opciones de plan**: `.plan-choice-list` es una lista única con borde y
  separadores entre filas (cada `.plan-choice` mide ~39px). Nombre y precio van juntos
  (precio `--text-base`), la descripción usa una línea con elipsis y el botón queda a la
  derecha; con `@container subscription-card (min-width: 520px)` todo cabe en una fila
  (`head desc action`) y en anchos menores la descripción pasa a la segunda línea (~58px).
  El plan actual lleva fondo `--accent-softer` y barra interior de acento.
- **Simulador**: los `input`/`select` de `.simulator-parameters` usan la misma escala
  compacta de las barras (30px de alto, texto de 12px, `padding-block: 0`) desde 641px;
  el `input-group` y el sufijo (`%`) acompañan la altura. En móvil (`≤640px`) conservan
  la escala táctil (38px). El subtítulo de cada tarjeta va **al lado del título**
  (misma fila, alineado por línea base) cuando el ancho lo permite y baja de línea si
  no cabe (regla general de cabeceras descrita abajo).
- **Configuración**: las tarjetas siguen el diseño del resto de módulos: sin
  `.icon-chip` en los títulos, sin iconos en las pestañas ni en el distintivo del plan,
  subtítulo alineado con el título (`margin-left: 0`) y la tabla de **Equipo** usa
  `card card-table` (tabla a sangre con paginación dentro de la tarjeta).
- **Configuración – Equipo**: columnas Miembro (solo el nombre), Correo, Rol
  (etiqueta `Badge`), Estado (`StatusBadge` con `memberStatus`), Último acceso y
  Acciones (botones `icon-button`: Editar y Remover, con `aria-label`/`title`). El rol ya
  no se cambia con un `select` en la fila. La cabecera de la tarjeta lleva, alineados a
  la derecha y con salto de línea, «Crear usuario», «Invitar por correo» y el
  `ColumnSelector` (variante `size="sm"`) como último elemento para que su menú se
  abra hacia la izquierda sin salir de la tarjeta ni de la pantalla. El modal
  «Editar miembro» (subtítulo con el nombre) usa `.field-grid-2` con Nombre completo,
  Correo electrónico, Rol y Estado, más un `PasswordInput` «Nueva contraseña»
  (opcional) debajo; en el propietario, Rol y Estado quedan deshabilitados.
- **Configuración – Roles y permisos**: el resumen del plan usa `.summary-strip`
  (`.summary-strip--compact` + `--plain`) con Estado, Usuarios, Cobradores, Clientes y
  un `.stat--wide` de «Módulos» con badges (`.badge-row`); la descripción de la tarjeta
  va en un `FieldHint` junto al título y la tarjeta mide ~133px de alto en escritorio
  (~187px en 390px). Solo se listan los permisos de módulos incluidos en el plan activo;
  el resto se conserva al guardar pero no se muestra. Los roles se reparten en
  `.roles-grid` y cada uno es una tarjeta `card card-table` (~265px de alto en
  escritorio con el plan de ejemplo) con `.role-card-head` (nombre + descripción en la
  misma línea y badges de usuarios/permisos) y un `.table-wrap` con la tabla en formato
  general (`<table class="table permission-table">`, cabecera «Módulo | Permisos»); los
  ajustes propios de `.card-table .permission-table` son `min-width: 0`, la columna de
  módulo (`th` de 92px, mayúsculas pequeñas) y celdas alineadas a la izquierda con
  salto de línea. Las
  etiquetas son estilo `.badge` (`.check-item` dentro de `.permission-list`: 20px de
  alto, `cursor: pointer`, sin casilla ni icono de check): sin marcar van neutras
  (`--ink-rgb` al 4%) y al activarse usan `--accent-soft` + `--border-accent` +
  `--accent-ink`. Una acción requiere la vista `.read` de su grupo: activar una acción
  activa su vista y quitar la vista quita las acciones del módulo. El cambio se aplica
  de forma optimista sobre la caché de `['org-members']` y se revierte si la API falla
  (sin deshabilitar ni parpadear). Las etiquetas bloqueadas (propietario o rol propio)
  usan `cursor: default`, no reaccionan al mouse y se muestran atenuadas.
  `.check-item` / `.check-box` son la versión general de `.menu-check` /
  `.menu-check-box` (misma casilla, también en menús).
- **Configuración – tarjetas compactas**: los campos se agrupan en `.field-grid-2`
  (2 columnas de `minmax(260px, 1fr)`, `row-gap` `--space-3`): en «Datos del negocio»
  van Nombre · Moneda / Zona horaria · Formato de fecha y en «Políticas de cobro»
  Mora · Días de gracia / Orden de aplicación · Métodos de pago. El bloque del logo
  (`.org-logo-field`) es una fila de 58px: avatar de 44px, texto y botones de acción
  (`.org-logo-actions`) a la derecha; en móvil los botones bajan de línea. Alturas en
  escritorio: «Datos del negocio» ~417→299px y «Políticas de cobro» ~336→272px.
- **Cabeceras de tarjeta**: el `.card-subtitle` dentro de `.card-header` arranca
  alineado con el título (`.card-header .card-title + .card-subtitle { margin-left: 0 }`);
  solo conserva la sangría de `1.75rem` cuando el título lleva `.icon-chip`
  (`.card-header .card-title:has(.icon-chip) + .card-subtitle`). El contenedor
  `div` que agrupa título + subtítulo es `flex` con `flex-wrap` (`.card-header >
  div:has(> .card-title + .card-subtitle)`, alineado por línea base, `column-gap: 0.5rem`):
  el subtítulo va **al lado del título si cabe** (caso normal en escritorio; cabecera de
  24px) y **baja de línea** cuando la tarjeta es angosta (p. ej. «Políticas de cobro» a
  375px, cabecera de 40px). Todos los módulos lo comparten (simulador, configuración,
  suscripción, etc.).
- **Configuración – quitar logo**: el botón «Quitar» del bloque del logo abre un modal
  de confirmación (`Quitar logo`, subtítulo con el nombre del negocio, acciones
  Cancelar / Quitar logo en `danger`); el logo solo se elimina al confirmar.
- **Fechas**: todo `Input type="date"` muestra el placeholder `día/mes/año` (title
  `Día/Mes/Año`) mientras está vacío, en lugar del formato nativo `dd/mm/aaaa` (es la
  máscara del navegador, que ignora el atributo `placeholder`). El `Input` dibuja el
  placeholder como overlay (`.date-input-wrap.is-empty .date-placeholder`) y oculta la
  máscara nativa y el resaltado del segmento (`::-webkit-datetime-edit*`), también con el
  campo enfocado. Al hacer clic en un campo vacío se abre el calendario nativo
  (`showPicker()`); si se teclea con el teclado, la clase `is-editing` revela el editor
  nativo para ver lo escrito. En la barra el placeholder usa el mismo tamaño (12px) que
  el texto del campo.
- **≤1120px**: `.kpi` pasa a `padding: 0.533rem 0.6rem` (8px / 9px) y el panel de la
  gráfica se coloca debajo de la gráfica.
- **≤760px**: el `dashboard-grid` pasa a una sola columna.
- **≤640px**: densidad móvil (`.app-shell .card`, `.app-shell .table`, `.app-shell .kpi`,
  `.app-content` con espacio para la barra inferior, etc.).
- `.stat-value` es una cifra de exhibición de fichas/planes, fuera de la escala de
  contenedores del panel.

### Auditoría de vistas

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

#### Hallazgos corregidos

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

### Archivos implicados

- `src/client/styles/tokens.css` — tokens de tipografía.
- `src/client/styles/base.css` — base tipográfica y utilidades de color.
- `src/client/styles/utilities.css` — clases `.text-2xs` … `.text-3xl`.
- `src/client/styles/layout.css` — `app-content`, `data-fill`, `data-wide`.
- `src/client/styles/components.css` — `.card`, `.panel`, `.table`, `.table-compact`.
- `src/client/styles/pages.css` — panel, tablas del panel, escala tipográfica del panel.

---

<!-- Fuente original: docs/PROGRESO-CREDIBAS.md -->

## Progreso CrediBas — resumen compacto entre sesiones

**Actualizado:** 2026-12-18 (reconciliación del esquema D1 de producción).
**Datos:** las pruebas locales usan Vitest + D1 en memoria. Con autorización, producción recibió únicamente las migraciones 0019–0024; 0024 marca la cuenta invitada de demo. No se modificaron transacciones ni datos de cartera.
**Comandos de verificación:** `npm run typecheck` · `npm run lint` · `npm test` (Vitest) · `wrangler d1 migrations list credibas-db --remote` · prueba de demo y carga de módulos en producción y local.

---

### 1. Hecho en esta iteración (✅)

| # | Cambio | Archivos |
|---|---|---|
| 1 | **Políticas de cobro por defecto aplicadas al nuevo préstamo** (mora diaria y días de gracia de `org.preferences`) | `src/client/modules/loans/loan-form.ts`, `src/client/modules/loans/NewLoanModal.tsx` |
| 2 | **Métodos de pago habilitados por organización**: el modal solo ofrece los configurados y `POST /api/payments` rechaza métodos no habilitados | `src/client/modules/payments/PaymentModal.tsx`, `src/worker/routes/payments.ts` |
| 3 | **Recordatorios configurables**: `reminderDaysBeforeDue` añadido al schema/merge (antes se guardaba en UI pero el backend lo descartaba) + campo en Configuración | `src/shared/validation.ts`, `src/worker/routes/organizations.ts`, `src/client/modules/settings/SettingsPage.tsx` |
| 4 | **Prueba nueva de preferencias**: persistencia, validación de rango y rechazo de método no habilitado | `tests/worker/org-preferences.test.ts` |
| 5 | **Optimización OpenCode**: DCP instalado (global, versión fijada), config `dcp.jsonc`, `AGENTS.md` del repo + sección global, este resumen | `~/.config/opencode/opencode.json`, `~/.config/opencode/dcp.jsonc`, `AGENTS.md` |
| 6 | **PAY-001 resuelto — concurrencia de pagos**: la inserción del pago es condicional al saldo real de la base; si otro pago consumió el saldo, el batch no escribe nada y responde 409 *conflicto*. Cubre modo regular (`total`) y abono a capital (`principal`) | `src/worker/repositories/payments.ts`, `src/worker/services/payment-service.ts`, `tests/worker/payment-concurrency.test.ts` |
| 7 | **Estado de promesas de cobranza**: migración `0021` (`promise_status`: `pending`/`kept`/`broken`), endpoint `PATCH /api/collections/activities/:id/promise` con auditoría, estado expuesto en `/activities` y `/promises`, control mínimo en la tabla de gestiones (badge + selector) | `migrations/0021_promise_status.sql`, `src/shared/validation.ts`, `src/shared/types.ts`, `src/worker/repositories/collections.ts`, `src/worker/routes/collections.ts`, `src/client/modules/collections/CollectionsPage.tsx`, `tests/worker/collection-promises.test.ts` |
| 8 | **Frecuencias ampliadas**: `bimonthly`, `quarterly`, `semiannual`, `yearly` (motor de fechas, anualización, validación, vista previa, formulario y migración `0023` que reconstruye `loans` para ampliar el CHECK) | `src/shared/finance/types.ts`, `src/shared/finance/dates.ts`, `src/shared/validation.ts`, `src/worker/routes/loans.ts`, `src/client/modules/loans/*`, `migrations/0023_loan_frequencies.sql` |
| 9 | **Condonación de mora e interés**: migración `0022` (`loan_waivers`), `POST/GET /api/loans/:id/waivers` con permiso `loans.adjust`, guardia atómica contra exceso/saldo obsoleto, ajuste de saldos y totales, auditoría `loan.waiver_created` | `migrations/0022_loan_waivers.sql`, `src/shared/validation.ts`, `src/worker/repositories/loans.ts`, `src/worker/routes/loans.ts`, `tests/worker/loan-waivers-frequencies.test.ts` |
| 10 | **Esquema de producción sincronizado**: se aplicaron las seis migraciones pendientes `0019`–`0024` en `credibas-db`; demo pública y datos de módulos vuelven a responder | `migrations/0019_retire_unimplemented_modules.sql`–`migrations/0024_demo_guest.sql` |

**Verificación de la iteración:** `npm run typecheck` ✅ 0 · `npm run lint` ✅ 0 · `npm test` ✅ **22 archivos / 93 pruebas**.
**Verificación de producción (2026-12-18):** `wrangler d1 migrations list credibas-db --remote` ✅ sin migraciones pendientes; `POST /api/public/demo` y `GET /api/auth/me` ✅ 200; panel, clientes, préstamos, pagos, cobros, caja y cuotas cargan datos. Reportes aparece bloqueado en la cuenta demo por el plan, como está previsto. El formulario de login se comprobó visualmente; no se envió un inicio de sesión con credenciales reales.
**Pendiente de diseño (fase posterior):** control de condonaciones en detalle del préstamo y ajuste visual del selector de estado de promesa.

**Observación de auditoría corregida:** los hallazgos sobre preferencias de mora/gracia/métodos/recordatorios que "se guardaban pero no se aplicaban" (identificados en la charla posterior a la auditoría) quedan resueltos para mora/gracia/métodos/recordatorios.

---

### 2. Pendiente priorizado (roadmap de producto, sin pagos online)

| Orden | Tema | Detalle | Tiempo estimado* |
| :---: | --- | --- | --- |
| P1 | **Política de mora** (decisión negocio) | Definir base (capital vs cuota), acumulativa vs recálculo, condonación; implementar y migrar | 1–2 días + decisión |
| P1 | **Tasa nominal vs efectiva** | Decidir comunicación (TEA/IRR) y mostrar en simulador/contrato | 0,5–1 día |
| ~~P1~~ | ~~**Concurrencia de pagos (PAY-001)**~~ | ✅ Hecho: guarda condicional en el batch + prueba de saldo obsoleto (regular y capital) | — |
| P1 | **Operación/lanzamiento** | 2FA, backups probados, staging aislado, CI rama `preview`, docs comerciales | 2–4 días |
| P2 | **Promesas y cobranza** | ✅ Estado hecho. Parcial: seguimiento automático/alertas al vencer promesa y motivo de no pago | 0,5–1 día |
| P2 | **Recibos PDF** | Comprobante imprimible/numeración (hoy solo detalle en pantalla) | 1–2 días |
| P2 | **Condonación de mora/interés** | ✅ Hecho (backend + auditoría). UI en detalle del préstamo queda para fase de diseño | — |
| P2 | **Frecuencias ampliadas** | ✅ Bimestral, trimestral, semestral y anual. Pendiente: dos veces al mes, balloon/pago único, solo intereses, gracia de capital | 1–2 días |
| P2 | **Reportes operativos/regulatorios** | Cartera por cobrador/producto, interés cobrado vs pendiente, mora devengada vs cobrada, estado de cuenta, cartera por calificación | 2–3 días |
| P2 | **Portabilidad total de datos** | Exportación JSON/CSV completa de la organización | 0,5 día |
| P2 | **Caja y tesorería** | Categorías personalizables, transferencias entre cobradores/conciliación, cierre masivo | 2–3 días |
| P3 | **Productos y originación** | Catálogo de productos, solicitud→evaluación→aprobación, modalidades faltantes (balloon, gracia capital, frecuencias) | 1–2 semanas |
| P3 | **Seguridad y roles** | Roles personalizados, 2FA, doble control en reversiones/condonación/arqueo | 1–2 días |
| P3 | **Contabilidad formal** | Asientos/cierre mensual/reportes regulatorios | 1–2 semanas |

\* Estimaciones de trabajo asistido; no incluyen validaciones legales ni proveedores externos.

---

### 3. Hallazgos de auditoría abiertos (referencia `docs/auditoria/`)

- **DEP-001 (P0):** origen canónico único / redesplegar Worker / unificar `APP_URL`, canonical, CSP (`cdn.jsdelivr.net`).
- **BILL-001 (P0):** proveedor de cobro recurrente (LAFISE stub; `PAYMENTS_PROVIDER: "manual"`) — fuera de alcance "sin pago online", pero documentado.
- **FIN-001 (P1):** política de mora (ver roadmap P1).
- **DOC/CI/OPS/ENV (P1):** docs comerciales, CI rama `preview`, 2FA/pentest/backups, staging.
- **PAY-001 ✅ resuelto** (ver punto 1, fila 6). Quedan abiertos **FIN-002 / DB-001 / SEC-001 / QA-001 / MAIN-001 (P2)** y **UI-001 / DEMO-001 / TMP-001 (P3)**.
- **UI-001 / DEMO-001 / TMP-001 (P3).**

### 4. Decisiones de negocio necesarias

1. Mora: ¿sobre capital o cuota total? ¿acumulativa o recalculada? ¿condonación autorizada?
2. Tasa: ¿comunicar nominal anual, TEA o ambas?
3. Días de gracia: ¿solo mora o también capital?
4. Convención de días/feriados para mora y vencimientos.
5. Planes: módulos y límites definitivos para micro/medianas (evitar crecimiento excesivo).

### 5. Notas de entorno

- OpenCode 1.19.5 (global `~/.config/opencode`): plugins activos `opencode-ctx` (file) + `@tarquinen/opencode-dcp@3.2.2`; MCP `zvec_grep`. Config DCP global `~/.config/opencode/dcp.jsonc` (`autoUpdate:false`, umbrales `45%`/`25%` del contexto del modelo).
- Si DCP y `opencode-ctx` se interfirieran: `OPENCODE_CTX_PLUGIN=0` desactiva ctx; `OPENCODE_CTX_MSGS=0` solo el recorte de mensajes.
- Reglas de trabajo: `AGENTS.md` (este repo) y sección global en `~/.config/opencode/AGENTS.md`.

---
