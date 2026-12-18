# Arquitectura, datos y seguridad

> Documento consolidado de Credibas. Arquitectura general, modelo de datos, c?lculos financieros, seguridad y documentaci?n en l?nea.
>
> Re?ne: `CREDIBAS_ARQUITECTURA.md`, `ARCHITECTURE.md`, `DATABASE.md`, `FINANCIAL-CALCULATIONS.md`, `SECURITY.md`, `INLINE-DOCUMENTATION.md`.

---

<!-- Fuente original: CREDIBAS_ARQUITECTURA.md -->

## Credibas — Arquitectura, servicios y base de datos

**Fecha:** 2026-12-18
**Fuentes:** `src/worker/app.ts`, `src/worker/index.ts`, `src/worker/*`, `src/shared/*`, `wrangler.jsonc`, `migrations/*`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/DEPLOYMENT.md`, verificación en vivo de cabeceras y endpoints.

---

### 1. Visión general

Monolito modular desplegado como **un único Cloudflare Worker** que sirve tres cosas desde el mismo origen:

1. **API REST** en `/api/*` (Hono 4).
2. **SPA React** compilada como assets estáticos (`dist/client`, con fallback SPA).
3. **Trabajos asíncronos**: Queue consumer + Cron Triggers.

```
Navegador
  ├── /*            → Static Assets (SPA React)
  └── /api/*        → Worker (Hono)
        ├── middleware: requestId, headers de seguridad, límite de cuerpo, no-store, CSRF,
        │               sesión, organización activa, bloqueo demo, suscripción escribible
        ├── rutas      → validación Zod (entrada) → servicios → repositorios
        ├── servicios  → reglas de negocio, transacciones (batch), auditoría, colas
        ├── D1 (SQLite) · R2 (archivos) · Queues (jobs) · Cron (mora, vencimientos, billing)
```

El mismo paquete TypeScript (`src/shared`) se comparte cliente/worker: validación Zod y motor financiero sin duplicar fórmulas.

---

### 2. Stack tecnológico (verificado en `package.json`)

| Capa | Tecnología |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, React Router 7, TanStack Query 5 |
| Estilos | CSS modular por capas (`tokens`, `base`, `components`, `layout`, `pages`, `utilities`) |
| Backend | Cloudflare Workers + Hono 4 |
| Base de datos | Cloudflare D1 (SQLite) con migraciones versionadas |
| Archivos | Cloudflare R2 (binding `FILES`) |
| Asíncrono | Cloudflare Queues + DLQ + Cron Triggers |
| Validación | Zod 4 (compartida cliente/servidor) |
| Finanzas | TypeScript propio + `decimal.js` |
| Pruebas | Vitest 4 + `@cloudflare/vitest-plugin` (runtime real de Workers) |
| Iconos / Fuentes | Lucide; Sora + Manrope autoalojadas (`@fontsource-variable`) |
| Gráficas | Chart.js 4.4.7 desde jsDelivr (cargado bajo demanda, con SRI) |

---

### 3. Organización de carpetas

```
src/
  client/                SPA React
    app/                 Router, guardas (RequireAuth/RequireOrganization/RequirePlatformAdmin)
    components/          ui, layout, brand, marketing, tables (reutilizables)
    hooks/ lib/ styles/  sesión, API, formato, tema, SEO, sistema visual
    modules/             auth, public, dashboard, clients, loans, installments,
                         payments, collections, cash, reports, settings,
                         subscriptions, admin
  shared/                Código compartido cliente + worker
    finance/             money, dates, schedule, late-fees, allocation, types
    billing/pricing.ts   Cotización de planes/módulos/add-ons
    plans/metrics.ts     Vocabulario de métricas de plan
    rbac.ts              Permisos y plantillas de roles
    validation.ts        Esquemas Zod
    types.ts / seo-routes.mjs
  worker/                API
    app.ts / index.ts    Composición Hono + entrypoint (fetch/scheduled/queue)
    middleware/          core, guards (permiso, módulo, suscripción), session
    routes/              15 módulos REST
    services/            auth, límites, préstamos, pagos, billing-cycle, correo, turnstile, pricing, payments/*
    repositories/        acceso a D1 parametrizado (siempre con org_id)
    jobs/                handlers (queue + cron), queue, types
    lib/                 crypto, passwords, session-cookie, html, xlsx, file-type, errors
functions/api/[[route]].ts   Reutiliza la app Hono en Cloudflare Pages
migrations/              0001…0018 (SQL versionado)
tests/                   unit + worker (integración en runtime de Workers)
scripts/                 build/limpieza, generación SEO/OG/demo seed
```

---

### 4. Capas del backend y convenciones

| Capa | Responsabilidad | Ubicación |
| --- | --- | --- |
| Middleware | request-id, headers, CSRF, sesión, org activa, permisos, guards | `src/worker/middleware` |
| Rutas | contrato HTTP, validación de entrada, códigos de estado | `src/worker/routes` |
| Servicios | reglas de negocio, transacciones, auditoría, colas | `src/worker/services` |
| Repositorios | SQL parametrizado sobre D1, siempre con `org_id` | `src/worker/repositories` |
| Motor financiero | cálculos puros sin I/O | `src/shared/finance` |

Regla declarada: una ruta no arma SQL; un repositorio no decide reglas de negocio.

**Multi-tenancy:** la organización activa vive en `sessions.org_id`; el middleware valida la membresía activa en cada request y expone `orgId`, `roleKey`, `permissions`. Nunca se acepta `org_id` del cliente. Todos los recursos ajenos devuelven **404**. Existe prueba de aislamiento (`tests/worker/isolation-payments.test.ts`).

---

### 5. Autenticación, sesiones y seguridad

| Control | Implementación | Evidencia |
| --- | --- | --- |
| Hash de contraseña | PBKDF2-SHA256, 100.000 iteraciones, sal 16 bytes, `crypto.subtle` | `lib/passwords.ts` |
| Sesión | token opaco 256 bits; cookie HttpOnly/Secure (HTTPS)/SameSite=Lax; en D1 solo SHA-256 | `lib/session-cookie.ts`, `repositories/sessions.ts` |
| Verificación de correo | código 6 dígitos (CSPRNG), hash, 10 min, 5 intentos, cooldown, rate limit | `services/auth-service.ts`, `migrations/0003` |
| CSRF | validación Origin/Referer en métodos mutables + SameSite | `middleware/core.ts` |
| Rate limit | ventanas fijas atómicas en D1 | `repositories/rate-limits.ts` |
| Turnstile | opcional; falla cerrado en producción sin secreto | `services/turnstile.ts` |
| Autorización | permisos atómicos; `requirePermission`, `requireModule`, `requirePlatformAdmin` | `middleware/guards.ts` |
| Entradas | Zod en cuerpos/query; whitelist de ordenamiento | `shared/validation.ts`, repositorios |
| Archivos | whitelist MIME + **magic bytes**, ≤10 MB, clave aleatoria R2, descarga autenticada | `lib/file-type.ts`, `routes/clients.ts` |
| Cabeceras | HSTS, CSP, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy | `src/worker/app.ts`, `public/_headers` |
| Webhook | HMAC-SHA256 + idempotencia `UNIQUE(provider, provider_ref)` | `routes/webhooks.ts` |
| Límite de cuerpo | 1 MB para JSON en métodos mutables (413) | `src/worker/app.ts` |

**Limitaciones de seguridad abiertas:** CSP admite `style-src 'unsafe-inline'` (quedan estilos en línea); 2FA no implementado; pentest y restauración de backups pendientes; concurrencia de pagos sin bloqueo optimista por versión (documentado en `docs/ARCHITECTURE.md`).

---

### 6. API REST — inventario por prefijo (`src/worker/routes/*`)

| Prefijo | Rutas | Endpoints aprox. |
| --- | --- | ---: |
| `/api/auth` | registro, login, logout, me, verificación, recuperación, sesiones, switch-org, invitaciones | 15 |
| `/api/organizations` | negocio actual, logo, miembros, roles/permisos, auditoría | 13 |
| `/api/clients` | CRUD lógico, export, documentos, meta/limits | 12 |
| `/api/loans` | preview, alta, listado, detalle, cuotas, pagos, ajuste, cancelación, export | 9 |
| `/api/installments` | listado y detalle | 2 |
| `/api/payments` | listado, registro, detalle, reversión, export | 5 |
| `/api/collections` | asignaciones, actividades, agenda, promesas | 7 |
| `/api/cash` | registros, actual, abrir, cerrar, arquear, movimientos | 7 |
| `/api/reports` | dashboard, portfolio, aging, payments, cashflow, export | 6 |
| `/api/subscriptions` | actual, config, facturas, pagos, adelanto, plan, catálogo, quote, solicitudes, start-free, cancel, resume | 16 |
| `/api/notifications` | listar, marcar, marcar todas | 3 |
| `/api/admin` | overview, organizaciones, planes, catálogo, billing, solicitudes, settings | 27 |
| `/api/public` | health, config, demo, plans, exchange-rate, contact | 6 |
| `/api/webhooks` | billing/:provider | 1 |
| `/api/files` | logo/:orgId | 1 |
| **Total** | | **~130** |

Prefijos protegidos por middleware global (`src/worker/app.ts`): CSRF, sesión, organización activa, `blockDemoWrites`, `requireWritableSubscription` (exentos auth, público, webhooks, admin y subscriptions).

---

### 7. Base de datos (D1 / SQLite)

#### 7.1 Convenciones (`docs/DATABASE.md`)
- IDs `TEXT` con prefijo (`cli_`, `lon_`, `pay_`…). Importes `INTEGER` en **centavos**; tasas en **puntos base**; fechas de negocio `TEXT YYYY-MM-DD`; timestamps epoch ms.
- `org_id` obligatorio en tablas operativas; borrado lógico de clientes; los movimientos financieros no se eliminan (se revierten y auditan).

#### 7.2 Tablas por dominio (49 tablas creadas en total)

| Dominio | Tablas |
| --- | --- |
| Identidad | `users`, `sessions`, `email_verifications`, `email_verification_codes`, `password_resets`, `login_attempts`, `rate_limits` |
| Organización / RBAC | `organizations`, `organization_members`, `roles`, `permissions`, `role_permissions`, `invitations` |
| Suscripciones / facturación | `plans`, `plan_limits`, `plan_modules`, `plan_addons`, `modules`, `module_dependencies`, `addons`, `subscriptions`, `subscription_usage`, `subscription_events`, `subscription_requests`, `subscription_addons`, `subscription_modules`, `subscription_change_history`, `usage_counters`, `invoices`, `billing_payments`, `payment_methods` |
| Operación de cartera | `clients`, `client_documents`, `loans`, `loan_schedule_versions`, `installments`, `loan_adjustments`, `payments`, `payment_allocations`, `payment_reversals` |
| Caja y cobros | `cash_registers`, `cash_movements`, `collection_assignments`, `collection_activities` |
| Transversal | `notifications`, `audit_logs`, `exchange_rates`, `settings`, `sequences` |

#### 7.3 Integridad y restricciones destacadas
- `CHECK` en estados y montos (`principal_cents > 0`, `interest_rate_bps >= 0`, `amount_cents > 0`, estados de cuota/pago/suscripción, etc.).
- Índices únicos parciales: `ux_clients_org_identification` (identificación no vacía), `ux_payment_reversals_payment` (una reversión por pago), `ux_cash_registers_one_open` (una caja abierta por organización y usuario), índice único parcial de solicitud pendiente por organización.
- Idempotencia: `ux_payments_idempotency` (migración `0009`/pagos) y `ux_billing_payments_provider_ref`.
- `batch()` de D1 para operaciones multi-tabla atómicas (pago + asignaciones + cuotas).
- Relaciones con `ON DELETE CASCADE` desde `organizations` para eliminar un tenant completo en procedimiento controlado (no expuesto en UI).

#### 7.4 Migraciones (18 archivos, aplicadas en orden)
`0001_core` · `0002_seed` · `0003_email_verification_codes` · `0004_subscription_requests` · `0005_modules_addons` · `0006_subscription_config` · `0007_billing_engine` · `0008_demo_session` · `0009_financial_integrity` · `0010_plan_copy` · `0011_usage_and_retention` · `0012_custom_plan_requests` · `0013_custom_limits` · `0014_plans_2026` · `0015_organization_logo_storage` · `0016_collector_cash_registers` · `0017_owner_cash_arqueo` · `0018_cash_close_and_arqueo`.

> El `README.md` menciona solo `0001`/`0002`; el conjunto real es 0018. Ver `CREDIBAS_MEJORAS.md`.

---

### 8. Trabajos asíncronos (Cron + Queues)

`src/worker/index.ts` expone `fetch`, `scheduled` y `queue`.

| Job | Origen | Acción |
| --- | --- | --- |
| `email.send` | Registro, invitaciones, comprobantes | Envía correo con proveedor (`console`/Cloudflare Email/relay/Resend) |
| `maintenance.refresh-overdue` | Cron y alta de préstamo | Marca cuotas vencidas y acumula mora |
| `notifications.installment-reminders` | Cron diario | Aviso in-app de cuotas próximas a vencer |
| `notifications.overdue-digest` | Cron diario | Resumen de cartera vencida |
| `billing.expire-subscriptions` | Cron diario | Expira suscripciones vencidas |
| `billing.charge-due` | Cron cada 15 min | Motor de cobro recurrente (hoy proveedor `manual`) |
| `cleanup.tokens` | Cron diario | Purga tokens/sesiones/rate limits y retención operativa |

Cron configurados en `wrangler.jsonc`: `*/15 * * * *` y `0 13 * * *`. El cron de 15 min refresca vencimientos por zona horaria de cada organización; el diario encola recordatorios, expiración y limpieza.

---

### 9. Servicios e infraestructura (implementado / configurado / previsto)

| Servicio | Estado | Evidencia |
| --- | --- | --- |
| Cloudflare Workers (API + assets) | Implementado y desplegado | `wrangler.jsonc`; health 200 en `workers.dev` |
| Cloudflare Pages | Implementado (host productivo operativo) | `credibas.pages.dev`, `functions/api/[[route]].ts` |
| D1 | Configurado y en uso | binding `DB`, migraciones remotas |
| R2 | Configurado | binding `FILES` |
| Queues + DLQ | Configurado | `wrangler.jsonc` |
| Cron Triggers | Configurado | `wrangler.jsonc` |
| Correo (relay Gmail) | Configurado (`EMAIL_PROVIDER=relay`) | `services/mailer.ts`, `docs/EMAIL-RELAY.md` |
| Turnstile | Configurado (site key; secreto en entorno) | `wrangler.jsonc`, `services/turnstile.ts` |
| Pasarela de pagos | Previsto / no operativo | `services/payments/lafise.ts` (stub), `PAYMENTS_PROVIDER=manual` |
| Dominio propio | Previsto | `docs/DEPLOYMENT.md` |
| CI/CD (GitHub Actions) | Configurado | `.github/workflows/{ci,deploy}.yml` |

#### 9.1 Nota de despliegue real (verificada 2026-12-18)
- `GET https://credibas.osais1000.workers.dev/api/public/health` → 200 `environment: production`.
- `GET https://credibas.pages.dev/api/public/health` → 200 `environment: production`.
- **CSP distinto entre hosts:** `pages.dev` incluye `cdn.jsdelivr.net`; `workers.dev` no. El build del Worker está **desactualizado** respecto al HEAD.
- Canonical/OG (`index.html`, `seo-routes.mjs`) apuntan a `credibas.pages.dev`; `APP_URL` en `wrangler.jsonc` apunta a `workers.dev`.
- `robots.txt`, `sitemap.xml`, `security.txt` responden 200 en ambos hosts; `/app` lleva `X-Robots-Tag: noindex, nofollow`.

#### 9.2 Costos de operación estimados (referencia; verificar tarifas vigentes)
- Cloudflare Workers Paid: desde ~USD 5/mes (incluye D1/Queues con cuotas; excedentes variables).
- R2: franja gratuita de almacenamiento/operaciones; sin egreso por salida.
- Dominio: ~USD 10–15/año.
- Turnstile y Pages: sin cargo de entrada.
- Coste dominante real: desarrollo/mantenimiento humano, no la plataforma.

---

### 10. Pruebas, calidad y build

- `npm test` → **16 archivos, 77 pruebas aprobadas** (2026-12-18).
- Cobertura temática: motor financiero (17), pricing (7), billing-cycle (7), plan-enforcement (6), members (6), format (5), custom-plan (5), isolation-payments (4), xlsx (4), catalog (3), demo-mode (3), email-verification (3), file-type (2), financial-integrity (2), advance-payment (2), cash-collectors (1).
- Scripts: `dev`, `build` (typecheck + vite build), `typecheck`, `lint` (ESLint), `deploy`, `db:migrate:local|remote`, `db:seed:demo`, `cf-typegen`.
- CI (`.github/workflows/ci.yml`): typecheck + lint + test + build para `main`/`develop` y PRs. Deploy en `main`.
- Nota: la rama operativa actual es `preview` (Pages); los workflows no disparan CI para `preview`.

---

### 11. Limitaciones arquitectónicas conocidas
- **Concurrencia de pagos:** sin bloqueo optimista por versión de préstamo; mitigado con rechazo de sobrepago y `MIN()` en acumuladores (documentado en `docs/ARCHITECTURE.md`).
- **D1/SQLite:** excelente para la etapa; límites de tamaño y concurrencia de escritura para carteras muy grandes.
- **Sin ORM:** SQL explícito, control y rendimiento; exige disciplina y pruebas (ya presentes).
- **CSP con estilos en línea:** deuda pendiente para endurecer `style-src`.
- **Dos hosts productivos:** consolidadar en un único origen para evitar drift y contenido duplicado.

---

<!-- Fuente original: docs/ARCHITECTURE.md -->

## Arquitectura

### Visión general

Credibas es un monolito modular desplegado como un único Worker de Cloudflare que sirve tres cosas:

1. **API REST** bajo `/api/*` (Hono).
2. **Aplicación React** compilada como assets estáticos (SPA).
3. **Trabajos asíncronos** mediante Queue consumer y Cron Triggers.

```
Navegador
   │
   ├── /*            → Static Assets (dist/client, SPA fallback)
   └── /api/*        → Worker
                         ├── Hono: middleware → rutas → servicios → repositorios
                         ├── D1 (datos relacionales)
                         ├── R2 (documentos)
                         ├── Queues (correo, recordatorios, limpieza)
                         └── Cron (mora, vencimientos, expiración de suscripciones)
```

El mismo paquete de TypeScript se comparte entre cliente y worker (`src/shared`). Eso permite validar con el mismo esquema Zod en ambos lados y reutilizar el motor financiero para la vista previa del calendario sin duplicar fórmulas.

### Capas del backend

| Capa | Responsabilidad | Ubicación |
| --- | --- | --- |
| Middleware | request id, headers, CSRF, sesión, organización activa, permisos | `src/worker/middleware` |
| Rutas | Contrato HTTP, validación de entrada, códigos de estado | `src/worker/routes` |
| Servicios | Reglas de negocio, transacciones, auditoría, colas | `src/worker/services` |
| Repositorios | SQL parametrizado sobre D1, siempre con `org_id` | `src/worker/repositories` |
| Motor financiero | Cálculos puros sin I/O | `src/shared/finance` |

Regla: una ruta no arma SQL y un repositorio no decide reglas de negocio.

### Multi-tenancy

- La organización activa se guarda en `sessions.org_id`.
- El middleware valida la membresía (`organization_members.status = 'active'`) en cada request y expone `orgId`, `roleKey` y `permissions`.
- **Nunca** se acepta un `org_id` enviado por el cliente como fuente de verdad.
- Todas las consultas de negocio filtran por `org_id`; las claves primarias son globales con prefijo (`cli_`, `lon_`, `pay_`).
- El acceso cruzado devuelve 404 (no 403) para no revelar existencia de recursos de otros negocios.
- Hay pruebas de integración que crean dos organizaciones y verifican que no se puedan leer ni operar recursos ajenos (`tests/worker/isolation-payments.test.ts`).

### Autenticación

Se implementó autenticación propia sobre primitivas estándar de la plataforma:

- Contraseñas: **PBKDF2-SHA256** vía WebCrypto, 100.000 iteraciones por defecto (configurable con `PASSWORD_ITERATIONS`), sal aleatoria de 16 bytes por usuario, comparación en tiempo constante.
- Sesiones: token opaco de 256 bits en cookie `HttpOnly`, `Secure` (cuando HTTPS), `SameSite=Lax`; en D1 solo se guarda el SHA-256 del token.
- Verificación de correo: **código de 6 dígitos** (CSPRNG) guardado solo como hash ligado al usuario, vigencia de 10 minutos, máximo 5 intentos por código, cooldown de 60 segundos y máximo 5 envíos por hora. Comparación en tiempo constante. Recuperación de contraseña e invitaciones siguen usando tokens de un solo uso hasheados con expiración y consumo atómico (`UPDATE ... RETURNING`).
- Rate limiting por IP y correo en el inicio de sesión (10 intentos cada 15 minutos) y CAPTCHA opcional.
- CSRF: validación de `Origin`/`Referer` en métodos mutables + `SameSite=Lax`.

**Evaluación de librerías**: se evaluó Better Auth (compatible con Workers y D1 vía Kysely), pero se descartó para esta fase porque impone su propio esquema y su ciclo de actualizaciones, mientras que el modelo de Credibas requiere tablas de dominio propias y control total de la sesión y la auditoría. No se implementa criptografía propia: todo se delega a WebCrypto.

### RBAC

- Permisos atómicos (`clients.read`, `payments.reverse`, …) en la tabla `permissions`.
- Cada organización tiene sus roles (`roles`) y la relación `role_permissions`.
- Al crear una organización se siembran cinco roles del sistema: Propietario, Administrador, Supervisor, Cobrador y Consulta.
- El frontend oculta acciones sin permiso, pero **el backend siempre vuelve a validar** (`requirePermission`).
- El administrador puede crear cuentas directamente desde Configuración → Equipo (`POST /api/organizations/members`): si no indica correo se genera `nombre@credibas.nic` (`MEMBER_EMAIL_DOMAIN`) y la respuesta entrega una contraseña temporal una sola vez. La acción queda auditada como `member.created`.

### Motor financiero

Módulo puro, sin dependencias del worker, reutilizado por el cliente para la vista previa:

- `money.ts`: parseo y formato, centavos, puntos base, reparto de residuos.
- `dates.ts`: fechas de negocio `YYYY-MM-DD` en UTC, suma de meses con ajuste de fin de mes.
- `schedule.ts`: interés plano, cuota fija (anualidad) y capital constante.
- `late-fees.ts`: mora simple diaria con período de gracia.
- `allocation.ts`: distribución de pagos con orden configurable y abonos a capital.

Detalle matemático en [FINANCIAL-CALCULATIONS.md](FINANCIAL-CALCULATIONS.md).

### Integridad transaccional

- D1 `batch()` ejecuta múltiples sentencias como **una transacción atómica**.
- Un pago se registra junto con sus asignaciones y la actualización de cuotas en un solo batch.
- La reversión nunca borra: cambia el estado del pago, resta lo aplicado, reabre cuotas y escribe `payment_reversals` + `audit_logs`.
- Los incrementos de pago son relativos (`paid_principal_cents + ?`) para no perder escrituras concurrentes.
- Los estados de cuota se recalculan en la misma sentencia SQL a partir de los nuevos totales.

Limitación conocida: si dos pagos concurrentes se calculan sobre el mismo estado, la asignación del segundo puede quedar desactualizada respecto a los saldos. D1 serializa las escrituras, pero no las lecturas previas. Mitigación actual: rechazo de pagos que exceden el saldo y `MIN()` en los acumuladores para no superar el total de la cuota. Próximo paso: bloqueo optimista por versión de préstamo.

### Trabajos asíncronos

| Job | Origen | Acción |
| --- | --- | --- |
| `email.send` | Registro, invitaciones, comprobantes | Envía correo con el proveedor configurado |
| `maintenance.refresh-overdue` | Cron 15 min y alta de préstamo | Marca cuotas vencidas y acumula mora |
| `notifications.installment-reminders` | Cron diario | Notificación in-app de cuotas por vencer |
| `notifications.overdue-digest` | Cron diario | Resumen de cartera vencida |
| `billing.expire-subscriptions` | Cron diario | Expira suscripciones fuera de período |
| `cleanup.tokens` | Cron diario | Purga tokens, sesiones y rate limits viejos |

El Cron de cada 15 minutos actualiza vencimientos por organización usando su zona horaria; el diario (13:00 UTC) encola recordatorios y limpieza.

### Frontend

- SPA con React Router 7. Rutas públicas, de autenticación, privadas y de plataforma.
- `AuthProvider` mantiene `/api/auth/me` y expone `hasPermission`.
- Estado de servidor con TanStack Query (cache, invalidación, reintentos acotados).
- Páginas privadas cargadas con `React.lazy` para reducir el bundle público.
- Sistema visual propio: tokens, componentes y composiciones por página. Sin librería de UI ni de gráficos; los gráficos son SVG/CSS con datos reales.

### Decisiones registradas

1. **Un solo Worker con assets** en lugar de Pages + Workers separados: menos superficie, mismo origen (cookies y CSRF simples), despliegue atómico.
2. **IDs con prefijo** (`org_`, `loan_`) en lugar de UUID puro: legibilidad en logs y auditoría. La validación usa un esquema propio, no `z.uuid()`.
3. **Importes en centavos**: evita errores de coma flotante y simplifica SQL.
4. **Sin ORM**: D1 + SQL parametrizado explícito para controlar índices y consultas.
5. **Correo por proveedor intercambiable** (`console`, Cloudflare Email Service, Resend).
6. **Pagos de suscripción desacoplados**: interfaz de proveedor + confirmación administrativa + webhook firmado idempotente.

---

<!-- Fuente original: docs/DATABASE.md -->

## Base de datos

D1 (SQLite) con migraciones versionadas en `migrations/`. Las migraciones se aplican en orden y nunca se editan después de publicadas: cualquier cambio va en un archivo nuevo (`0003_...sql`).

### Convenciones

| Tema | Regla |
| --- | --- |
| Identificadores | `TEXT` con prefijo de dominio + UUID (`cli_…`, `lon_…`). Se generan en la aplicación. |
| Importes | `INTEGER` en centavos. Nunca `REAL`. |
| Tasas | `INTEGER` en puntos base (500 = 5,00 %). |
| Fechas de negocio | `TEXT` `YYYY-MM-DD` (UTC, sin hora). |
| Marcas de tiempo | `INTEGER` epoch en milisegundos. |
| Tenancy | Todas las tablas de negocio incluyen `org_id` con FK a `organizations`. |
| Borrado | Los registros financieros no se eliminan; se cambian de estado y se auditan. Clientes usan borrado lógico (`deleted_at`). |

### Tablas

#### Identidad

| Tabla | Propósito |
| --- | --- |
| `users` | Cuentas, hash de contraseña (PBKDF2), verificación de correo, flag de administrador de plataforma. |
| `sessions` | Sesiones activas con hash del token, IP, user agent, organización activa y expiración. |
| `email_verifications` | Tokens de enlace de un solo uso (histórico; el flujo actual usa códigos). |
| `email_verification_codes` | Códigos de 6 dígitos hasheados, con expiración, cooldown de reenvío e intentos. |
| `password_resets` | Tokens de un solo uso para restablecer contraseña. |
| `login_attempts` | Intentos de acceso para bloqueo progresivo. |
| `rate_limits` | Ventanas fijas para rate limiting atómico. |

#### Organizaciones y RBAC

| Tabla | Propósito |
| --- | --- |
| `organizations` | Negocio (tenant), moneda, zona horaria, estado. |
| `organization_members` | Membresía usuario↔organización con rol y estado. |
| `roles` | Roles por organización; los cinco del sistema se siembran al crear el negocio. |
| `permissions` | Catálogo global de permisos atómicos. |
| `role_permissions` | Permisos asignados a cada rol. |
| `invitations` | Invitaciones por correo con token hasheado y expiración. |

#### Suscripciones y facturación

| Tabla | Propósito |
| --- | --- |
| `plans` | Planes comerciales (precio mensual/anual, prueba, gracia, características). |
| `plan_limits` | Límites por plan (`users`, `clients`, `active_loans`, …). |
| `subscriptions` | Suscripción por organización (una sola, `UNIQUE(org_id)`). |
| `subscription_usage` | Snapshots de consumo por período (para histórico). |
| `subscription_events` | Bitácora de cambios de plan, cancelaciones y pagos. |
| `invoices` | Facturas SaaS con número único. |
| `billing_payments` | Pagos de suscripción, manuales o por proveedor; `UNIQUE(provider, provider_ref)` para idempotencia. |

#### Operación

| Tabla | Propósito |
| --- | --- |
| `clients` | Expediente del cliente; `UNIQUE(org_id, code)` y `UNIQUE(org_id, identification)` parcial. |
| `client_documents` | Metadatos de archivos en R2. |
| `loans` | Préstamo con condiciones, totales y versión de calendario vigente. |
| `loan_schedule_versions` | Versiones del calendario (inicial, reestructuraciones, abonos). |
| `installments` | Cuotas de la versión vigente con montos pagados y mora acumulada. |
| `loan_adjustments` | Reestructuraciones, abonos y cancelaciones con motivo. |
| `payments` | Pagos confirmados o revertidos. |
| `payment_allocations` | Distribución de cada pago por cuota y componente. |
| `payment_reversals` | Motivo, responsable y fecha de cada reversión (una por pago). |
| `cash_registers` | Apertura y cierre de caja con arqueo. |
| `cash_movements` | Ingresos/egresos vinculados a su operación de origen. |
| `collection_assignments` | Cartera asignada a un cobrador. |
| `collection_activities` | Llamadas, visitas, mensajes, promesas y notas. |
| `notifications` | Avisos in-app y por correo. |
| `audit_logs` | Quién hizo qué, antes y después, con IP y user agent. |
| `exchange_rates` | Tipos de cambio por par y fecha. |
| `settings` | Configuración por organización (`org_id`) o global (`org_id NULL`). |
| `sequences` | Secuencias por organización (códigos de cliente y préstamo). |

### Índices relevantes

- `ux_members_org_user`, `ix_members_user` — resolución de membresías.
- `ux_clients_org_code`, `ux_clients_org_identification` (parcial), `ix_clients_org_name`.
- `ix_loans_org_status`, `ix_loans_org_client`.
- `ix_installments_org_due`, `ix_installments_org_loan`.
- `ux_installments_loan_version_number` — evita duplicar cuotas.
- `ix_payments_org_paid_at`, `ix_payments_org_loan`.
- `ux_payment_reversals_payment` — una reversión por pago.
- `ix_audit_logs_org`, `ix_audit_logs_entity`.

### Aislamiento por tenant

- `org_id` es obligatorio en todas las tablas operativas.
- Los repositorios reciben el `orgId` resuelto por la sesión y lo incluyen en el `WHERE`.
- Los recursos ajenos devuelven 404.
- La FK `ON DELETE CASCADE` desde `organizations` permite eliminar un tenant completo en un procedimiento administrativo controlado (no expuesto en la UI).

### Migraciones

```bash
npm run db:migrate:local    # base local de desarrollo
npm run db:migrate:remote   # D1 remoto (requiere wrangler autenticado)
```

**Producción**: revisar el SQL, hacer backup (export de D1 o Time Travel) y aplicar en ventana controlada. Nunca aplicar `DROP` sin autorización.

### Datos de demostración

`seeds/demo.sql` crea una organización de ejemplo con clientes, préstamos y pagos. Solo para desarrollo local; no se ejecuta en producción.

---

<!-- Fuente original: docs/FINANCIAL-CALCULATIONS.md -->

## Cálculos financieros

Todo el motor vive en `src/shared/finance` y es puro (sin I/O), por lo que el cliente puede previsualizar exactamente el mismo resultado que guarda el backend.

### Unidades y redondeo

- **Importes**: enteros en la unidad menor (centavos). `C$ 1,234.56` → `123456`.
- **Tasas**: puntos base por período. `5 %` → `500` bps.
- **Aritmética**: `decimal.js` con 28 dígitos de precisión.
- **Redondeo**: `HALF_UP` a centavos, una sola vez por cálculo.
- **Residuos**: al dividir un total entre cuotas, los centavos sobrantes se reparten uno por cuota desde la primera (`divideCents`). La suma de las partes siempre es exactamente el total.

### Fechas

- Fechas de negocio como `YYYY-MM-DD` en UTC, sin hora, para evitar corrimientos por zona horaria.
- Frecuencias:
  - Diaria: +1 día.
  - Semanal: +7 días.
  - Quincenal: +14 días.
  - Mensual: +1 mes con ajuste al último día del mes destino (`31 ene → 28/29 feb`).
  - Personalizada: +N días (1–365).
- La primera cuota vence en la fecha indicada; no puede ser anterior al desembolso (validado en backend y en formulario).

### Métodos de amortización

#### 1. Interés plano (`flat_interest`)

El interés se calcula sobre el capital inicial durante todo el plazo.

```
interés total = capital × tasa × n
cuota         = (capital + comisión) / n + interés total / n
```

- Capital por cuota constante; interés por cuota constante.
- La tasa anualizada mostrada es `tasa × períodos por año`.

#### 2. Cuota fija / anualidad (`fixed_installment`)

Interés sobre saldo insoluto con pago constante.

```
i = tasa por período
cuota teórica = P × i / (1 − (1 + i)^−n)
interés_k = round(saldo × i)
capital_k = cuota − interés_k
saldo_k   = saldo_(k−1) − capital_k
```

- Si la cuota redondeada no cubre el interés del período, se rechaza con `negative_amortization` (evita amortización negativa silenciosa).
- La última cuota ajusta el capital al saldo restante para cerrar en cero exacto.
- Caso de referencia (probado): `P = 5.000.000` centavos, `i = 450` bps, `n = 12` → interés total `1.769.526` centavos, saldo final `0`.

#### 3. Capital constante (`declining_principal`)

```
capital_k = P / n (reparto exacto con residuos)
interés_k = round(saldo_(k−1) × i)
cuota_k   = capital_k + interés_k
```

- Cuota decreciente; útil cuando el cliente quiere pagar menos interés total.
- Si la tasa es 0, coincide con cuota fija sin intereses.

### Comisiones

- `feeCents` es el total de comisión y se reparte entre las cuotas con el mismo criterio de residuos.
- Se muestra en cada cuota y suma al total a pagar.
- No se incluye en el capital ni genera interés.

### Mora

Mora simple, sin capitalización:

```
mora = saldo_vencido × (mora_diaria_bps / 10.000) × días_vencidos
días_vencidos = max(0, fecha_actual − fecha_vencimiento − días_de_gracia)
saldo_vencido = total_cuota − pagos_aplicados (capital + interés + comisión)
```

- Redondeo `HALF_UP` a centavos.
- Ejemplo probado: cuota de `100.000`, pagada `40.000`, mora diaria `50` bps (0,5 %), 2 días de gracia, 10 días de atraso → `60.000 × 0,005 × 8 = 2.400` centavos.
- La mora acumulada se recalcula en cada cobro y en el job diario; nunca se cobra dos veces porque al pagar se descuenta de `late_fee_accrued_cents`.

### Distribución de pagos

Orden por defecto (configurable por organización en Configuración):

```
mora → interés → capital → comisión
```

Algoritmo:

1. Se ordenan las cuotas abiertas por fecha de vencimiento (la más antigua primero).
2. Para cada cuota se aplica el monto disponible en el orden configurado, sin superar el saldo de cada componente.
3. Si el pago no alcanza para toda la deuda, queda aplicado hasta donde llegue; el remanente se reporta (`unappliedCents`).
4. Si el pago excede la deuda total, el backend lo rechaza (no se aceptan sobrantes sin destino).

Ejemplo probado: cuota de `100.000` (capital `90.000`, interés `10.000`), mora `2.000`, pago `50.000` →
mora `2.000` + interés `10.000` + capital `38.000`.

### Abonos a capital

- `mode: 'capital'` aplica el monto solo al capital de las cuotas más antiguas.
- Después del abono, el backend **reamortiza** el saldo insoluto: crea una nueva versión del calendario con el capital restante, el mismo número de cuotas abiertas, la misma tasa y el siguiente vencimiento.
- Las cuotas impagas anteriores quedan como `restructured`; los pagos se conservan íntegros.
- Todo queda en `loan_adjustments` + `audit_logs`.

### Reestructuración

- Solo sobre saldo insoluto (capital pendiente de cuotas abiertas).
- Genera nueva versión (`loan_schedule_versions`) y marca las cuotas impagas previas como `restructured`.
- Nunca reescribe cuotas pagadas ni el historial de pagos.
- Parámetros ajustables: número de cuotas, tasa y primer vencimiento.

### Estados

| Cuota | Significado |
| --- | --- |
| `pending` | Abierta, aún no vence. |
| `partial` | Tiene pagos parciales. |
| `paid` | Capital + interés + comisión cubiertos. |
| `overdue` | Venció sin cubrirse. |
| `restructured` | Reemplazada por una versión nueva del calendario. |
| `cancelled` | Anulada con el préstamo. |

| Préstamo | Significado |
| --- | --- |
| `active` | Vigente con cuotas abiertas. |
| `settled` | Todas las cuotas pagadas (se marca en la misma transacción del pago). |
| `cancelled` | Anulado sin pagos (o tras revertirlos). |
| `restructured` | Reservado para estados operativos futuros. |
| `defaulted` | Reservado para cartera en cobro judicial. |

### Verificación

`tests/unit/finance.test.ts` cubre:

- Suma de meses con fin de mes y días.
- Parseo de montos con separadores.
- Reparto exacto de residuos.
- Interés plano, cuota fija y capital constante (sumas exactas y saldo cero).
- Rechazo de tasas/capital inválidos y amortización negativa.
- Mora con y sin gracia.
- Distribución por orden, remanente y avance a la siguiente cuota.
- Abono a capital.

---

<!-- Fuente original: docs/SECURITY.md -->

## Seguridad

### Controles implementados

#### Autenticación

- **PBKDF2-SHA256** con WebCrypto: 100.000 iteraciones por defecto, sal de 16 bytes por usuario, clave derivada de 32 bytes. No se implementa criptografía propia.
- Comparación de hashes en tiempo constante.
- Contraseña mínima: 8 caracteres con al menos una letra y un número (validado en cliente y servidor).
- Verificación de correo con **código de 6 dígitos** generado con CSPRNG, almacenado solo como hash (`SHA-256(userId:código)`), vigencia de 10 minutos, 5 intentos máximo, cooldown de 60 segundos y 5 envíos por hora. El código nunca se registra en logs ni se devuelve al cliente.
- **Límite de intentos**: 10 intentos de inicio de sesión por IP y correo cada 15 minutos, más Turnstile cuando está configurado. La cuenta no se bloquea por correo, así un atacante no puede dejarla inutilizable.
- **Rate limiting** atómico en D1 (`INSERT … ON CONFLICT … RETURNING`) por IP y por identificador.

#### Sesiones

- Token opaco de 256 bits; en D1 solo se almacena su SHA-256.
- Cookie `HttpOnly`, `SameSite=Lax`, `Secure` cuando la petición es HTTPS, `Path=/`, 30 días.
- Expiración absoluta, revocación individual y global ("cerrar otras sesiones").
- Rotación de contraseña revoca todas las sesiones.
- `last_used_at` se actualiza como máximo cada 5 minutos para reducir escrituras.

#### Verificación y recuperación

- Tokens de un solo uso, aleatorios, hasheados en reposo.
- Verificación de correo: 24 h. Recuperación: 1 h.
- El consumo es atómico (`UPDATE … RETURNING`), por lo que un token no puede usarse dos veces ni en solicitudes concurrentes.
- La solicitud de recuperación responde igual exista o no el correo (evita enumeración).

#### CSRF y CORS

- Métodos mutables (`POST`, `PUT`, `PATCH`, `DELETE`) validan `Origin` y, si falta, `Referer` contra el host real y `APP_URL`.
- Cookies `SameSite=Lax` como segunda barrera.
- Sin CORS abierto: la API se consume desde el mismo origen.
- Webhooks exentos de CSRF, protegidos por firma HMAC-SHA256.

#### Autorización

- Permisos atómicos verificados en el backend (`requirePermission`).
- La organización activa proviene de la sesión; nunca de un header o body del cliente.
- Recursos de otras organizaciones devuelven **404** (no 403) para no filtrar existencia.
- El panel de plataforma exige `users.is_platform_admin = 1`; un usuario normal recibe 404.
- **Alta directa de usuarios**: exige `members.invite` y el actor no puede asignar un rol con permisos que no posee. La cuenta nace verificada, con contraseña temporal aleatoria que se muestra una sola vez; la contraseña nunca se guarda en claro, se registra en auditoría ni se envía por correo.

#### Validación y entradas

- Todos los cuerpos y parámetros se validan con Zod antes de tocar la base.
- Consultas SQL siempre parametrizadas (sin interpolación de valores).
- Listas de ordenamiento por whitelist (`SORTABLE`) para evitar inyección por `ORDER BY`.
- React escapa por defecto; no se usa `dangerouslySetInnerHTML`.
- Archivos: tipo MIME en whitelist, máximo 10 MB, nombre saneado, clave aleatoria en R2 y descarga autenticada con `Content-Disposition: attachment`.

#### Cabeceras

- API: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Cross-Origin-Resource-Policy`, `Strict-Transport-Security`, `Permissions-Policy`, `Cache-Control: no-store`.
- Assets estáticos: CSP con `default-src 'self'`; scripts propios, Turnstile y Chart.js desde jsDelivr (versión fija con SRI), sin scripts inline; `frame-ancestors 'none'`, HSTS.

#### Datos financieros

- Importes en enteros; operaciones multi-tabla en `batch` atómico.
- Pagos confirmados no se eliminan: reversión con motivo, responsable, fecha y auditoría.
- `payment_reversals` tiene índice único por pago.
- `audit_logs` registra acción, entidad, antes/después, IP y user agent.
- Los logs de aplicación no incluyen contraseñas, tokens, números de tarjeta ni montos asociados a personas. Excepción: fuera de producción, el proveedor `console` imprime el texto del correo generado para poder probar los enlaces.

#### Secretos

- Nunca en el repositorio. `.dev.vars` está ignorado.
- En producción se cargan con `wrangler secret put`.
- El panel no muestra secretos; solo indica si están configurados.

### Modelo de amenazas (resumen)

| Amenaza | Mitigación |
| --- | --- |
| Acceso cruzado entre negocios | `org_id` de sesión + pruebas de aislamiento |
| Robo de sesión | Cookie HttpOnly/Secure, token hasheado, revocación |
| Fuerza bruta | Rate limit + bloqueo progresivo + Turnstile |
| CSRF | Validación de origen + SameSite |
| XSS | Escape de React + CSP + sin HTML dinámico |
| Inyección SQL | Consultas parametrizadas + whitelists |
| Archivos maliciosos | MIME whitelist, tamaño, descarga forzada |
| Webhook falso | HMAC-SHA256 + idempotencia por `provider_ref` |
| Repudio de pagos | Auditoría + reversión trazable |
| Abuso de límites de plan | Límites en D1 verificados en backend |
| Enumeración de cuentas | Respuestas genéricas en recuperación |

### Riesgos abiertos y siguientes pasos

1. **Turnstile**: en desarrollo se omite si no hay secreto; en producción se falla cerrado. Falta configurar el secreto real y probar el flujo completo.
2. **Proveedor de pagos**: el webhook está listo, pero falta integrar un proveedor que acepte negocios en Nicaragua y verificar su disponibilidad y requisitos actuales.
3. **2FA**: no implementado. Recomendado para propietarios y administradores.
4. **Backups**: D1 ofrece Time Travel; falta documentar el procedimiento operativo y probar una restauración.
5. **Concurrencia de pagos**: ver limitación en [ARCHITECTURE.md](ARCHITECTURE.md#integridad-transaccional). Próximo paso: bloqueo optimista por versión de préstamo.
6. **Revisión legal**: términos y privacidad requieren validación de un abogado antes de comercializar.
7. **Pentest**: pendiente antes de producción con datos reales.

### Reporte de vulnerabilidades

Escribe a `seguridad@credibas.app` con pasos de reproducción. No publiques detalles antes de recibir respuesta.

---

<!-- Fuente original: docs/INLINE-DOCUMENTATION.md -->

## Documentación en línea (Inline Documentation)

Guía para comentar el código de Credibas de forma consistente. El objetivo es
que cualquier persona (o IA) encuentre una variable, entienda una decisión y
sepa por qué un valor es el que es sin recorrer medio proyecto.

El código se entiende solo; el comentario explica **lo que el código no dice**:
la intención, la regla de negocio, la unidad y el motivo.

### 1. Qué se comenta siempre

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

### 2. Qué no se comenta

- Lo que ya dicen el nombre o el tipo (`// suma` sobre `total = a + b`).
- Código comentado: se elimina; para recuperarlo está el historial de git.
- La firma repetida en texto si el JSDoc solo añade el nombre.
- Comentarios en inglés en archivos de interfaz en español.

### 3. Cómo se escribe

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

### 4. Nombres fáciles de encontrar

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

### 5. Ejemplos del proyecto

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

### 6. Lista de verificación antes de entregar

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

### 7. Funciones y vocabulario compartido (no duplicar)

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

---
