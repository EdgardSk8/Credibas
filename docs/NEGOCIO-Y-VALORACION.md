# Negocio y valoraci?n

> Documento consolidado de Credibas. Qu? es Credibas, su modelo comercial, m?dulos, valoraci?n econ?mica y mejoras de producto.
>
> Re?ne: `CREDIBAS_DUE_DILIGENCE.md`, `CREDIBAS_VALORACION.md`, `CREDIBAS_MODULOS.md`.

---

<!-- Fuente original: CREDIBAS_DUE_DILIGENCE.md -->

## Credibas — Due Diligence (Presentación del negocio y auditoría integral)

**Fecha del informe:** 2026-12-18
**Objeto:** Credibas — plataforma SaaS de gestión de créditos, cartera y cobros
**Repositorio analizado:** `EdgardSk8/Credibas` (rama local `preview`, HEAD `d3245f3`)
**Sitios públicos verificados:** `https://credibas.pages.dev` y `https://credibas.osais1000.workers.dev`

> Metodología: lectura directa del código fuente, migraciones, documentación y pruebas; ejecución de la suite de pruebas; y recorrido en vivo de la aplicación publicada y de la demo de solo lectura. No se modificó código ni base de datos. No se exponen secretos ni datos personales.

---

### 1. Resumen ejecutivo

Credibas es una aplicación SaaS **multiempresa (multi-tenant)** para que prestamistas y negocios de crédito administren **clientes, préstamos, calendario de cuotas, pagos, cobros y caja**, con un motor financiero propio, auditoría y suscripciones por planes.

**Lo que está construido y verificado:**
- Aplicación web funcional (React 19 + TypeScript + Vite) con área pública de marketing y área privada de trabajo.
- API REST sólida (~130 endpoints) sobre Cloudflare Workers + Hono 4.
- Base de datos relacional D1 (SQLite) con **49 tablas**, 18 migraciones versionadas y ~80 índices.
- Motor financiero puro y testeado (interés plano, cuota fija/anualidad, capital constante; mora; distribución de pagos).
- RBAC de 5 roles del sistema con permisos atómicos verificados en backend.
- Módulo comercial: planes, límites, módulos, complementos, solicitudes de cambio y facturación manual; administración de plataforma.
- **77 pruebas automatizadas en 16 archivos, todas aprobadas** (`npm test`, 2026-12-18), incluyendo aislamiento multi-tenant y motor financiero.
- Sitios públicos operativos: `/`, páginas de marketing, `/api/public/health` → `ok: true`.

**Lo que NO está listo o no existe (evidencia):**
- **No hay cobro automático operativo.** El adaptador LAFISE es un *stub* que lanza `PaymentProviderUnavailable`; el proveedor configurado es `manual` (`wrangler.jsonc`, `src/worker/services/payments/lafise.ts`). La activación de planes depende de aprobación administrativa.
- **Módulos anunciados sin implementar:** `cobranza_avanzada` (rutas/GPS/WhatsApp) y `sucursales`; los "roles personalizados" no existen como tales (solo permisos por rol editable). `0014_plans_2026.sql` incluye `cobranza_avanzada` en los planes Professional y Business, pero no hay rutas que la consuman.
- **Sin clientes de pago ni ingresos verificables** en los repositorios. Toda valoración como negocio SaaS es hipotética.
- **Pendientes de lanzamiento:** revisión legal/DPA, restauración de backups probada, 2FA, pentest, alertas/runbook, y proveedor de pagos real.
- **Drift de despliegue:** hay dos hosts productivos activos (`pages.dev` y `workers.dev`) con cabeceras/CSP distintas; el canonical/OG apunta a `pages.dev` mientras `APP_URL` apunta a `workers.dev`.

**Veredicto del producto:** producto técnico de calidad alta para su etapa (v0.1.0), con base real y pruebas; listo para un **piloto interno controlado**, no todavía para comercializar con clientes reales sin cerrar los bloqueantes externos y completar el cobro.

---

### 2. Ficha del negocio

| Dimensión | Hallazgo (con evidencia) |
| --- | --- |
| **Qué es** | SaaS de administración de préstamos y cartera. `README.md`, `docs/ARCHITECTURE.md`. |
| **Problema que resuelve** | Sustituye hojas de cálculo y procesos manuales en préstamos, cuotas, mora, cobros y caja; centraliza cartera y trazabilidad. `src/client/modules/public/LandingPage.tsx`, `FeaturesPage.tsx`. |
| **Cliente objetivo** | Prestamistas individuales, negocios de crédito, financieras y equipos de cobranza en Nicaragua/Centroamérica. Evidencia: moneda NIO/USD, zona `America/Managua`, locale `es-NI`, teléfono nicaragüense, comparables locales en `docs/PRICING-RESEARCH.md`. |
| **Necesidades que cubre** | Expedientes de clientes, simulador, calendario de cuotas, registro/distribución de pagos, reversión auditada, gestión de cobros, caja con arqueo, reportes (cartera, mora, aging, flujo) y control de suscripción. |
| **Ventajas competitivas** | Motor financiero propio verificable; aislamiento por organización; validación de límites en backend; planes/límites configurables desde BD (no hardcode); operación local (NIO/USD, es-NI); precio agresivo frente a comparables globales. |
| **Modelo de ingresos** | Suscripción mensual/anual por plan + complementos de capacidad + módulos opcionales por plan. Evidencia: `plans`, `plan_limits`, `modules`, `addons`, `subscription_requests`. |
| **Modelo de suscripción** | Gratis (prueba única 14 días) → solicitud de plan → aprobación administrativa → activa → expira/cancela con modo solo lectura. `docs/PLANES-Y-MODULOS.md`, `src/worker/routes/subscriptions.ts`, `src/worker/services/limits.ts`. |
| **Estado comercial** | Precios en producción publicados en USD, leídos de D1 vía `/api/public/plans` (verificado en vivo). |

#### 2.1 Precios reales verificados (fuente: `/api/public/plans` + `migrations/0014_plans_2026.sql`)

| Plan | Mensual | Anual | Usuarios | Clientes | Préstamos activos | Cobradores | Almacenamiento |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Gratis (`trial`) | $0 (prueba única 14 días) | — | 1 | 30 | 15 | 0 | 50 MB |
| Solo | $10.00 | $100 | 1 | 100 | 50 | 0 | 100 MB |
| Starter | $14.90 | $149 | 2 | 200 | 100 | 1 | 250 MB |
| Professional | $39.90 | $399 | 8 | 1,000 | 500 | 5 | 2,048 MB |
| Business | $79.90 | $799 | ∞ | ∞ | ∞ | ∞ | 10,240 MB |

- Los valores salen de la tabla `plans`/`plan_limits` y se editan en `/admin/planes`; no están fijos en el código.
- Complementos: `+500 clientes` ($3/mes), `+500 préstamos` ($5/mes), `+1 usuario` ($2/mes), `+5 GB` ($3/mes). Módulos opcionales: Equipo ($3), Cobranza avanzada ($5), Caja ($7), Reportes ($6). Fuente: `migrations/0005_modules_addons.sql`, `0014_plans_2026.sql`.
- **Inconsistencia documental:** `docs/SUBSCRIPTIONS.md` y `docs/PRICING-RESEARCH.md` siguen reflejando la escalera previa (Starter $9.90 / Professional $24.90 / Business $49.90); la fuente real es la escalera de 5 planes de `0014`. La `docs/PLANES-Y-MODULOS.md` sí está actualizada.

---

### 3. Investigación de la aplicación (funcionalidad real)

#### 3.1 Área pública
Rutas verificadas en código (`src/client/app/App.tsx`) y en vivo: `/`, `/funcionalidades`, `/precios`, `/contacto`, `/terminos`, `/privacidad`, y 404. SEO con metas por ruta (`src/shared/seo-routes.mjs`, `src/client/lib/seo.ts`), sitemap, robots y `security.txt` (verificados 200 en vivo).

#### 3.2 Autenticación y acceso
Registro, verificación de correo por código de 6 dígitos, login, recuperación/restablecimiento, cambio de contraseña, sesiones (listar/revocar/cerrar otras), invitaciones, onboarding, conmutación de organización. Fuente: `src/worker/routes/auth.ts`, `middleware/session.ts`, `services/auth-service.ts`.

#### 3.3 Aplicación privada — módulos verificados en la demo (solo lectura)
Navegación observada en la demo: Panel, Clientes, Préstamos, Cuotas, Pagos, Cobros, Caja, Historial de cajas, Simulador, Configuración, Suscripción, Planes. **Reportes no aparece** porque el plan de la demo (Professional, escalera nueva) no incluye el módulo `reports` (consistente con `0014`: `mod_reports` solo en Business).

| Módulo | Estado real | Base de la afirmación |
| --- | --- | --- |
| Panel / Dashboard | Operativo (KPIs, gráficas Chart.js, próximos vencimientos) | `dashboard/DashboardPage.tsx`; en vivo con datos demo |
| Clientes | Operativo (listado, filtros, columnas, export XLSX, ficha, documentos) | `modules/clients/*`, `routes/clients.ts`; en vivo |
| Préstamos | Operativo (alta, simulador, calendario, ajuste/reestructuración, cancelación, export) | `modules/loans/*`, `routes/loans.ts`, `services/loan-service.ts` |
| Cuotas | Operativo (calendario global filtrar por estado/fecha) | `modules/installments/*`, `routes/installments.ts` |
| Pagos | Operativo (registro con distribución automática, abono a capital, reversión, export) | `modules/payments/*`, `services/payment-service.ts` |
| Cobros | Operativo (asignaciones, gestiones, promesas, agenda) | `modules/collections/*`, `routes/collections.ts`; requiere módulo `collections` |
| Caja | Operativo (cajas por cobrador, apertura, movimientos, cierre, arqueo) | `modules/cash/*`, `routes/cash.ts`; requiere módulo `cash` |
| Reportes | Operativo **solo si el plan incluye `reports`** | `routes/reports.ts` con `requireModule('reports')` |
| Configuración | Operativo (datos del negocio, logo, políticas, equipo, roles/permisos, auditoría, apariencia/temas) | `modules/settings/SettingsPage.tsx` (1.407 líneas), `routes/organizations.ts` |
| Suscripción / Planes | Operativo (uso, plan actual, solicitar plan, facturas, armar plan) | `modules/subscriptions/*`, `routes/subscriptions.ts` |
| Administración de plataforma | Operativo (resumen MRR/ARR, organizaciones, planes, solicitudes, catálogo, pagos) | `modules/admin/*`, `routes/admin.ts` |

#### 3.4 Roles y permisos
5 roles del sistema (`src/shared/rbac.ts`): Propietario, Administrador, Supervisor, Cobrador, Consulta. Permisos atómicos y `effectivePermissions` (una acción exige el `.read` de su grupo). El backend revalida siempre con `requirePermission` (`middleware/guards.ts`); los recursos ajenos devuelven 404.

#### 3.5 Funcionalidades incompletas o parciales (reales)
- `cobranza_avanzada` (rutas de cobro, GPS, WhatsApp): **solo catálogo**, sin rutas ni UI.
- `sucursales`: límite en `plan_limits` y visible en comparativa/uso, **sin módulo implementado**.
- Roles personalizados: no existe creación de roles nuevos; solo edición de permisos de roles existentes.
- Cobro automático con tarjeta: **no operativo** (adaptador LAFISE pendiente; proveedor `manual`).
- En demo (solo lectura) el constructor "Arma tu plan" dispara `POST /api/subscriptions/quote`, bloqueado por `blockDemoWrites` → observed 403 en consola en `/app/suscripcion`.

---

### 4. Investigación del código fuente (resumen; detalle en ARQUITECTURA)

- **Volumen:** ~38.260 líneas de código fuente en `src/` (90 archivos cliente, 69 worker, 13 shared) + 18 migraciones (1.126 líneas) + 2.270 líneas de pruebas.
- **Arquitectura:** monolito modular en un único Worker de Cloudflare (API + SPA + cron + cola). Capas middleware → rutas → servicios → repositorios; motor financiero puro compartido cliente/servidor.
- **Seguridad (código real):** PBKDF2-SHA256 (100k iteraciones) vía WebCrypto; sesión opaca 256 bits en cookie HttpOnly/Secure/SameSite=Lax, solo hash SHA-256 en D1; CSRF por Origin/Referer; rate limiting atómico; Zod en entradas; SQL parametrizado; whitelists de orden; magic bytes para archivos; CSP/HSTS/X-Frame-Options; enmascarado de respuestas; HMAC-SHA256 con idempotencia en webhook de billing (`routes/webhooks.ts`, `docs/SECURITY.md`).
- **Calidad:** typecheck y lint configurados; 77 pruebas unitarias + integración en runtime real de Workers; documentación técnica extensa y comentarios de intención. Sin ORM (SQL explícito).
- **Limitaciones conocidas y documentadas:** concurrencia de pagos sin bloqueo optimista por versión (`docs/ARCHITECTURE.md`); CSP permite `style-src 'unsafe-inline'`; 2FA ausente.

---

### 5. Base de datos (resumen; detalle en ARQUITECTURA)

- 49 tablas, importes en centavos, tasas en puntos base, fechas de negocio `YYYY-MM-DD`, timestamps en epoch ms. `docs/DATABASE.md`.
- Multi-tenancy por `org_id` en todas las tablas operativas; PK con prefijo (`cli_`, `lon_`, `pay_`).
- Integridad: `CHECK` de estados/importes, FX `ON DELETE` controladas, índices únicos parciales (`ux_clients_org_identification`, `ux_payment_reversals_payment`, etc.), `batch()` atómico en operaciones multi-tabla.
- Migraciones versionadas 0001–0018; `0002_seed` idempotente. `docs/DATABASE.md`, `migrations/*`.
- Riesgo de escalabilidad: D1/SQLite; adecuado para la etapa, con límites para carteras muy grandes o alta concurrencia de escritura.

---

### 6. Infraestructura y servicios (implementado vs. configurado vs. previsto)

| Servicio | Estado | Evidencia |
| --- | --- | --- |
| Cloudflare Workers (API + assets) | **Implementado y desplegado** | `wrangler.jsonc`, `/api/public/health` 200 en `workers.dev` |
| Cloudflare Pages (frontend/API preview) | **Implementado y activo** (producción operativa actual) | `credibas.pages.dev`, `functions/api/[[route]].ts` |
| Cloudflare D1 (SQLite) | **Configurado y en uso** | `wrangler.jsonc` (binding `DB`), migraciones aplicadas en remoto |
| Cloudflare R2 (documentos/logo) | **Configurado** | binding `FILES`, `routes/files.ts` |
| Cloudflare Queues + DLQ | **Configurado** | `wrangler.jsonc`, `jobs/*` |
| Cron Triggers | **Configurado** (`*/15`, `0 13`) | `wrangler.jsonc`, `jobs/handlers.ts` |
| Correo (relay Gmail / Resend / console) | **Configurado (relay)** | `EMAIL_PROVIDER=relay`, `services/mailer.ts`, `docs/EMAIL-RELAY.md` |
| Turnstile | **Configurado** (site key pública; secreto en entorno) | `wrangler.jsonc`, `services/turnstile.ts` |
| Dominio propio | **Previsto** (hoy `*.workers.dev` y `*.pages.dev`) | `docs/DEPLOYMENT.md`, `wrangler.jsonc` |
| Pasarela de pagos (LAFISE / Stripe / otros) | **Previsto / no operativo** | `services/payments/lafise.ts` (stub), `docs/PAGOS-LAFISE.md` |
| GitHub Actions CI/CD | **Configurado** (CI en `main`/`develop`; deploy en `main`) | `.github/workflows/*` |

**Costos de operación estimados (referencia aproximada, verificar tarifas vigentes):** el mayor costo fijo es el plan Cloudflare Workers Paid (~USD 5/mes), más dominio (~USD 10–15/año) y consumo variable bajo de D1/R2/Queues. Turnstile y Pages no tienen costo de entrada. Con la carga actual (etapa temprana) el costo de infraestructura sería de un dígito a bajo dos dígitos de USD al mes; el costo dominante es desarrollo y operación humana, no la plataforma.

> **Alerta de despliegue:** los dos hosts productivos están desincronizados: el CSP de `workers.dev` **no** incluye `cdn.jsdelivr.net` mientras `pages.dev` sí; el HTML en vivo muestra "Prueba gratis 15 días". Esto indica que el Worker sirve un build anterior al HEAD y que el repositorio aún contiene copy de "15 días" en `src/shared/seo-routes.mjs`. Ver `CREDIBAS_MEJORAS.md`.

---

### 7. Auditoría de experiencia de usuario (recorrido real)

- **Diseño visual:** sistema propio coherente (tokens, componentes reutilizables, Sora/Manrope autoalojadas, tema claro "gold" y oscuro, temas adicionales Océano/Atardecer). Consistente con el sistema de diseño del ecosistema (`DISENO-COMPARATIVO.md`).
- **Navegación:** barra superior pública; sidebar privada agrupada en "Operación" y "Negocio", con opción de modo hamburguesa; los módulos no incluidos en el plan se ocultan. Verificado en vivo.
- **Responsive:** hojas de estilo con múltiples breakpoints (6.554 líneas CSS); en la demo y páginas públicas la estructura es adaptable (barra/cajón en móvil). No se ejecutó una matriz exhaustiva de dispositivos en esta auditoría.
- **Facilidad de aprendizaje:** etiquetas en español, ayudas contextuales (`FieldHint`), estados vacíos, paginación, selector de columnas, exportaciones.
- **Consistencia:** componentes globales (`Button`, `Field`, `Modal`, `Badge`, `Toasts`, `Pagination`, `ColumnSelector`); cambios recientes unificaron Caja/Reportes/Configuración al patrón de tablas.
- **Accesibilidad:** foco visible de 2 px, `prefers-reduced-motion`, contraste corregido según la auditoría previa (`PRODUCTION_READINESS.md` §14); residual: `style-src 'unsafe-inline'` y estilos en línea en varias vistas.
- **Rendimiento:** Lighthouse reportado 93–99 en Performance y 100 en SEO (auditoría previa 2026-12-09); páginas privadas con `React.lazy`; Chart.js cargado bajo demanda.
- **Claridad de procesos:** buena en general; el flujo de activación de planes (solicitud → aprobación administrativa) puede sorprender al usuario, y la copy del FAQ ("El cambio se aplica de inmediato") no refleja exactamente ese flujo.

---

### 8. Evaluación técnica (0–100)

| Dimensión | Puntuación | Justificación con evidencia |
| --- | ---: | --- |
| Funcionalidades | **82** | 12 módulos operativos + admin; faltan cobranza avanzada, sucursales, roles personalizados y cobro automático. |
| Arquitectura | **86** | Monolito modular limpio por capas, motor financiero puro compartido, sin ORM con SQL parametrizado; acoplamiento controlado. |
| Base de datos | **85** | 49 tablas normalizadas, integridad/constraints/índices, `batch` atómico y multi-tenant; limites de D1/SQLite y concurrencia de pagos documentada. |
| Seguridad | **82** | Controles sólidos implementados y probados; restan 2FA, pentest, backups probados, CSP sin `unsafe-inline` y proveedor de pagos real. |
| Diseño | **86** | Sistema visual maduro y consistente, a11y cuidada; deuda menor de estilos en línea. |
| Infraestructura | **72** | Cloudflare bien explotado y desplegado; drift entre dos hosts productivos, staging no confirmado como aislado y CI no cubre `preview`. |
| Escalabilidad | **74** | Worker/D1/R2/Queues escalan para la etapa; SQLite y concurrencia de escritura limitan carteras muy grandes sin rediseño. |
| Mantenibilidad | **84** | Documentación extensa, convenciones claras, 77 pruebas, typecheck/lint; documentación parcialmente desactualizada (precios, README) y archivos grandes. |
| **Promedio ponderado** | **≈81** | Producto técnico sólido para etapa temprana; brecha principal en comercialización/cobro real y gobernanza de despliegue. |

---

### 9. Valoración económica (resumen; detalle y cálculo en `CREDIBAS_VALORACION.md`)

Sin clientes de pago ni ingresos verificables en el repositorio, se ofrecen tres enfoques con escenarios conservador/intermedio/optimista y supuestos explícitos:

- **A. Coste de reconstrucción:** rango **USD 55k–190k** según equipo y tarifas (LatAm vs. internacional).
- **B. Valor de venta como activo de software:** rango **USD 40k–230k**, descontando por ausencia de tracción y por deuda de comercialización.
- **C. Valoración como negocio SaaS (hipotética):** depende de clientes de pago y ARR que hoy no existen; se modelan escenarios etiquetados como hipótesis.

---

### 10. Riesgos y faltantes de información

1. **Comerciales:** ausencia de clientes/ingresos/churn verificables; precios son "hipótesis" según la propia copy pública y `docs/PRICING-RESEARCH.md`.
2. **Cobro:** sin pasarela operativa, la renovación depende de proceso manual (aprobación del admin).
3. **Operación:** drift de deploys (dos URLs, builds distintos), staging aislado no confirmado, backups/restore sin prueba documentada de restauración.
4. **Cumplimiento:** términos/privacidad y DPA sin validación legal; datos financieros y personales de clientes finales implican obligaciones regulatorias en Nicaragua no evaluadas aquí.
5. **Seguridad:** 2FA, pentest y monitoreo/alertas pendientes.
6. **Documentación:** desalineada en precios (SUBSCRIPTIONS/PRICING-RESEARCH) y conteo de migraciones en README.
7. **Datos no disponibles:** métricas de uso, costos reales de Cloudflare, contratos, propiedad intelectual formal, y estado real de staging.

---

### 11. Conclusión

Credibas es un **producto de software serio y bien construido para su madurez**, con un núcleo financiero verificable, multi-tenancy real y una arquitectura moderna y mantenible. Su valor presente es principalmente **tecnológico (activo de código y producto)**, no un negocio SaaS con métricas demostradas. Para convertirlo en un negocio vendible falta cerrar: (1) cobro/renovación automatizable o proceso operativo formal, (2) coherencia de despliegue y staging aislado, (3) cumplimiento legal y seguridad de producción (2FA, pentest, backups), y (4) tracción comercial medible.

**Recomendación:** mantener el foco en cerrar el bloqueante de cobro y la gobernanza de despliegue antes de invertir en comercialización; simultáneamente corregir las promesas de producto (módulos no implementados) para evitar riesgo comercial/legal.

---

#### Anexo — Evidencia ejecutada en esta auditoría

- `npm test` → **16 archivos, 77 pruebas aprobadas** (2026-12-18).
- `GET https://credibas.osais1000.workers.dev/api/public/health` → `{"ok":true,...}`.
- `GET https://credibas.pages.dev/api/public/health` → `{"ok":true,...}`.
- `GET /api/public/plans` → escalera de 5 planes con precios reales listados arriba.
- Recorrido en navegador: landing, demo de solo lectura (`POST /api/public/demo`), `/app`, `/app/suscripcion`, `/app/clientes`; se observó 403 en consola en `/app/suscripcion` (ver `CREDIBAS_MEJORAS.md`).
- Inspección de cabeceras HTTP (CSP/HSTS/X-Frame-Options/X-Robots-Tag) en `workers.dev` y `pages.dev`.

---

<!-- Fuente original: CREDIBAS_VALORACION.md -->

## Credibas — Valoración económica

**Fecha:** 2026-12-18
**Base:** auditoría de código, base de datos, documentación y verificación en vivo (ver `CREDIBAS_DUE_DILIGENCE.md`).

> **Advertencia metodológica.** No se encontraron en el repositorio clientes de pago, contratos, ingresos, MRR, churn ni estados financieros verificables. Por tanto, la valoración como **negocio SaaS** es necesariamente **hipotética** y se etiqueta como tal. La valoración del **activo de software** (coste de reconstrucción y venta del código/producto) sí se apoya en evidencia medible: ~38.260 líneas de código, 49 tablas, ~130 endpoints y 77 pruebas automatizadas.

---

### 1. Metodología

Tres enfoques complementarios:

1. **A. Coste de reconstrucción (replacement cost):** cuánto costaría a un equipo profesional volver a construir un producto equivalente *desde cero* (sin acceso a este código). Se estima por componentes en meses-persona (PM) y se multiplica por tarifas de mercado.
2. **B. Valor de venta del software (asset sale):** cuánto pagaría un comprador por el código, documentación, marca, derechos de explotación y hoja de ruta, sin ingresos demostrados. Se aplica un múltiplo del coste de reconstrucción ajustado por calidad, deuda y ausencia de tracción.
3. **C. Valoración como negocio SaaS:** valor presente de ingresos recurrentes. Solo aplica si hay clientes de pago; al no existir, se modelan **escenarios hipotéticos** explícitamente marcados.

---

### 2. Escenario A — Coste de reconstrucción

#### 2.1 Composición estimada (escenario intermedio ≈ 14 meses-persona)

| Componente | PM (intermedio) | Evidencia del alcance |
| --- | ---: | --- |
| Descubrimiento, arquitectura y sistema de diseño | 1.0 | `docs/ARCHITECTURE.md`, tokens/componentes |
| Diseño UI/UX y sitio público de marketing | 1.4 | 5 páginas públicas + SEO + 6.554 líneas CSS |
| Frontend privado (12 módulos, 90 archivos) | 3.8 | `src/client` (~23.500 líneas) |
| Backend/API, auth, RBAC y multi-tenancy | 3.0 | `src/worker` (~12.600 líneas), `src/shared` (~2.200) |
| Motor financiero, pagos, caja y reportes | 2.0 | `src/shared/finance`, `services/*` |
| Base de datos y migraciones | 0.8 | 18 migraciones, 49 tablas, ~80 índices |
| QA y pruebas (unitarias + integración) | 1.1 | 77 pruebas en 16 archivos |
| DevOps, CI/CD, seguridad y observabilidad | 0.6 | `wrangler.jsonc`, `.github/workflows`, headers, CSP |
| Documentación técnica | 0.3 | 19 documentos en `docs/` + `PRODUCTION_READINESS.md` |
| **Total** | **14.0** | |

#### 2.2 Escenarios de coste

Tarifas asumidas (coste cargado, no precio de venta): equipo en Nicaragua/LatAm ~USD 2.500–4.500/PM; nearshore senior ~USD 5.000–7.000/PM; internacional senior ~USD 10.000–15.000/PM.

| Escenario | PM | Tarifa/PM | Coste estimado | Supuestos |
| --- | ---: | ---: | ---: | --- |
| **Conservador** | 9 | USD 3.000 | **≈ USD 27.000** | Equipo reducido local, reutilización, pulido moderado, sin certificaciones. |
| **Intermedio** | 14 | USD 4.500 | **≈ USD 63.000** | Equipo senior LatAm combinado, pruebas y seguridad estándar, diseño sólido. |
| **Optimista** | 20 | USD 8.000 | **≈ USD 160.000** | Equipo nearshore/internacional, hardening de producción completo, mejor diseño y documentación. |

**Lectura:** el coste de reconstrucción razonable del producto actual se sitúa alrededor de **USD 27.000–160.000**, con un punto medio del orden de **USD 60.000**. El código ya escrito y probado representa, por sí solo, un activo de ese orden.

**Confianza:** alta en el volumen/estructura (medido); media en la productividad asumida (varía con seniority y herramienta).

---

### 3. Escenario B — Valor de venta del software (activo)

Se parte del coste de reconstrucción y se aplica un múltiplo de activo. Como **no hay ingresos ni clientes verificables**, el comprador compra un producto y una base técnica, no un flujo de caja. Factores que **descuentan**: ausencia de tracción, cobro no operativo, drift de despliegue, pendientes de seguridad/legal. Factores que **premian**: calidad del código, pruebas, documentación, multi-tenancy, motor financiero y marca/dominio.

| Escenario | Valor estimado | Razonamiento |
| --- | ---: | --- |
| **Conservador** | **USD 25.000 – 40.000** | ~0,6–1,0× reconstrucción conservadora. Comprador con poca capacidad de comercialización; exige invertir en cobro, legal y hardening. |
| **Intermedio** | **USD 55.000 – 90.000** | ~0,8–1,4× reconstrucción intermedia. Comprador con canal de ventas que valora el producto terminado y la base multi-tenant. |
| **Optimista** | **USD 130.000 – 230.000** | Comprador estratégico (financiera/fintech o proveedor de software con distribución) que valora marca, base de código, documentación y hoja de ruta; incluye contratos/relaciones de pasarela si se transfieren. |

**Múltiplos de referencia del mercado (pre-revenue):** las adquisiciones de SaaS sin ingresos suelen pactarse entre **0,5× y 2×** el coste de reconstrucción, con primas por equipo fundador, marca o sinergia comercial. Los casos con ingresos usan 1–6× ARR (etapa temprana), que aquí no aplica.

**Confianza:** media. El rango es amplio porque el precio final depende fuertemente del comprador y de la habilidad de comercialización.

---

### 4. Escenario C — Valoración como negocio SaaS (HIPOTÉTICA)

> **Ninguno de los datos de clientes o ingresos de esta sección existe hoy.** Son escenarios construidos para ilustrar cómo cambiaría el valor si el producto consiguiera tracción. No deben usarse como proyección ni promesa.

#### 4.1 Metodología
- Ingreso recurrente anual (**ARR**) = clientes de pago × ARPU mensual × 12.
- Múltiplo de ARR para SaaS SMB temprano: **2–4×** (< USD 100k ARR); 4–6× con crecimiento y retención fuertes.
- Costos operativos: infraestructura Cloudflare (baja), soporte/operación, pasarela de pago (~2,5–3,5% + fijo), marketing/adquisición.
- El valor total razonable = **máx(valor por ARR, valor del activo)**; en etapas tempranas el activo suele piso del valor.

#### 4.2 Escenarios hipotéticos

| Supuesto (hipotético) | Conservador | Intermedio | Optimista |
| --- | ---: | ---: | ---: |
| Clientes de pago | 10 | 50 | 150 |
| ARPU mensual (blended) | USD 20 | USD 30 | USD 40 |
| MRR | USD 200 | USD 1.500 | USD 6.000 |
| **ARR** | **USD 2.400** | **USD 18.000** | **USD 72.000** |
| Churn mensual asumido | 6% | 4% | 3% |
| Margen bruto | 80% | 85% | 88% |
| Múltiplo ARR aplicado | 2× | 3–4× | 4–6× |
| Valor por recurrencia | USD 4.800 | USD 54.000–72.000 | USD 288.000–432.000 |
| **Valor total estimado (recurrencia + activo)** | **USD 30.000 – 45.000** | **USD 75.000 – 140.000** | **USD 300.000 – 550.000** |

**Confianza:** baja (no hay datos reales). Sirve para mostrar sensibilidad: el valor se dispara si se demuestra retención y adquisición repetible; con 10 clientes el negocio todavía vale principalmente por su tecnología.

#### 4.3 Costos de operación estimados (contexto)
- **Infraestructura:** Cloudflare Workers Paid (~USD 5/mes base) + dominio (~USD 10–15/año) + consumo variable de D1/R2/Queues (bajo en etapa temprana). Turnstile/Pages sin costo de entrada.
- **Variable por cobro:** comisión de la pasarela (cuando exista) ~2,5–4,5% + fijo por transacción.
- **Humano:** soporte/operación, mantenimiento y evolución del producto (principal costo real).

---

### 5. Resumen de valoración

| Enfoque | Conservador | Intermedio | Optimista | Confianza |
| --- | ---: | ---: | ---: | --- |
| A. Reconstrucción | USD 27.000 | USD 63.000 | USD 160.000 | Alta/media |
| B. Venta del software (activo) | USD 25.000–40.000 | USD 55.000–90.000 | USD 130.000–230.000 | Media |
| C. Negocio SaaS (hipotético) | USD 30.000–45.000 | USD 75.000–140.000 | USD 300.000–550.000 | Baja |

**Conclusión de valoración:** el valor defendible **hoy** es el de un **activo de software pre-comercial** del orden de **USD 25.000–90.000** (según comprador y capacidad de explotación). Solo con tracción comercial demostrada el negocio pasaría a valorarse por recurrencia (escenario C).

---

### 6. Riesgos que afectan la valoración (cuantificados cualitativamente)

| Riesgo | Impacto en valor |
| --- | --- |
| Sin clientes/ingresos ni cobro automático | Mantiene el valor en el rango de "activo de software", no de SaaS con ARR. |
| Drift de despliegue y staging no confirmado | Descuento y coste de puesta en orden operativo. |
| Pendientes legales/DPA, 2FA, pentest, backups | Coste de hardening estimado en semanas-persona; condición para vender a clientes reales. |
| Módulos anunciados no implementados (sucursales, cobranza avanzada) | Riesgo comercial/legal; obliga a completar o retirar promesas. |
| Dependencia de D1/SQLite y concurrencia de pagos | Escala bien en etapa temprana; posible rediseño en carteras grandes. |
| Documentación desalineada (precios) | Bajo impacto económico, pero afecta confianza en due diligence. |

---

### 7. Qué aumentaría el valor (hoja de ruta de valorización)

1. **Cobro operativo** (pasarela o proceso recurrente formal) → convierte el producto en negocio facturable.
2. **Primeros 10–50 clientes de pago** con retención medida → habilita valoración por ARR.
3. **Cerrar pendientes de seguridad y legal** (2FA, pentest, DPA, backups probados) → reduce descuento.
4. **Staging aislado y despliegue único/estable** → baja riesgo operativo.
5. **Completar o retirar módulos no implementados** → elimina riesgo de reclamación.
6. **Marca/dominio propio y caso de éxito documentado** → mejora el múltiplo en venta estratégica.

---

<!-- Fuente original: CREDIBAS_MODULOS.md -->

## Credibas — Inventario de módulos y funcionalidades

**Fecha:** 2026-12-18
**Fuente:** `src/client/app/App.tsx`, `src/worker/app.ts`, `src/worker/routes/*`, `src/worker/middleware/guards.ts`, `src/shared/rbac.ts`, `migrations/*`, `docs/PLANES-Y-MODULOS.md`.

> Criterio de estado: **Operativo** = rutas + UI + lógica + validaciones implementadas y verificables; **Parcial** = funciona con limitaciones o depende de configuración; **Catálogo/Previsto** = existe en datos/planes pero sin rutas ni UI funcional.

---

### 1. Mapa rápido de módulos

| Módulo | Ruta UI | Estado | Módulo de plan requerido |
| --- | --- | --- | --- |
| Sitio público | `/`, `/funcionalidades`, `/precios`, `/contacto`, `/terminos`, `/privacidad` | Operativo | — (público) |
| Autenticación / cuenta | `/login`, `/registro`, `/recuperar-contrasena`, `/restablecer-contrasena`, `/verificar-correo`, `/invitacion`, `/onboarding` | Operativo | — |
| Panel (Dashboard) | `/app` | Operativo | `core` |
| Clientes | `/app/clientes` | Operativo | `clients` |
| Préstamos | `/app/prestamos`, `/app/prestamos/nuevo` | Operativo | `core` |
| Simulador | `/app/simulador` | Operativo | `core` |
| Cuotas | `/app/cuotas` | Operativo | `core` |
| Pagos | `/app/pagos` | Operativo | `core` |
| Cobros | `/app/cobros` | Operativo | `collections` |
| Caja | `/app/caja`, `/app/caja/historial` | Operativo | `cash` |
| Reportes | `/app/reportes` | Operativo (si `reports`) | `reports` |
| Configuración | `/app/configuracion` | Operativo | `org.*` / `team` |
| Suscripción | `/app/suscripcion`, `/app/planes` | Operativo | `billing.*` |
| Administración de plataforma | `/admin`, `/admin/organizaciones`, `/admin/planes`, `/admin/solicitudes`, `/admin/catalogo`, `/admin/pagos`, `/admin/organizaciones/:id/suscripcion` | Operativo (`is_platform_admin`) | — |
| Cobranza avanzada (GPS/rutas/WhatsApp) | — | **Catálogo/Previsto** | `cobranza_avanzada` (sin rutas) |
| Sucursales | — | **Catálogo/Previsto** | límite `branches` (sin módulo) |
| Roles personalizados | — | **No implementado** | — (solo editar permisos de roles existentes) |

---

### 2. Detalle por módulo

#### 2.1 Sitio público y SEO
- **Páginas:** `modules/public/{LandingPage,FeaturesPage,PricingPage,ContactPage,LegalPage,NotFoundPage}.tsx`.
- **SEO:** metas por ruta en `src/shared/seo-routes.mjs`; sitemap y `security.txt` generados en build (`scripts/vite-plugin-seo.mjs`); imágenes OG por página en `public/og/*.png`.
- **API:** `GET /api/public/health`, `/config`, `/plans`, `/exchange-rate`; `POST /api/public/contact`, `/demo`.
- **Nota:** `seo-routes.mjs` aún publica "Prueba gratis 15 días" (producto = 14).

#### 2.2 Autenticación y sesiones
- **Páginas:** `modules/auth/*` (7 pantallas).
- **API (`routes/auth.ts`, 15 endpoints):** `/register`, `/login`, `/logout`, `/me`, `/verify-email-code`, `/resend-verification`, `/forgot-password`, `/reset-password`, `/change-password`, `/sessions` (GET/DELETE), `/sessions/revoke-others`, `/switch-org`, `/invitations/:token`, `/accept-invitation`.
- **Seguridad:** PBKDF2-SHA256, cookie HttpOnly/Secure/SameSite=Lax, hash de token en D1, rate limiting, verificación por código de 6 dígitos (`services/auth-service.ts`, `lib/passwords.ts`, `lib/session-cookie.ts`).
- **Tablas:** `users`, `sessions`, `email_verification_codes`, `email_verifications`, `password_resets`, `login_attempts`, `rate_limits`, `invitations`.

#### 2.3 Panel (Dashboard)
- **Página:** `modules/dashboard/DashboardPage.tsx`, `DashboardCharts.tsx`.
- **API:** `GET /api/reports/dashboard`.
- **Contenido verificado en vivo:** KPIs (cartera pendiente, capital colocado, cobrado hoy, cartera vencida), gráfica de colocación vs. cobranza (Chart.js vía CDN), próximos vencimientos.
- **Dependencia:** `core`; datos por moneda y zona horaria del negocio.

#### 2.4 Clientes
- **Páginas:** `ClientsPage`, `ClientFormModal`, `ClientDetailModal`.
- **API (`routes/clients.ts`, 12 endpoints):** listar/crear, `GET /export.xlsx`, `GET/PATCH/DELETE /:id` (borrado lógico), documentos (`/:id/documents`, `/documents/:documentId`), `GET /meta/limits`.
- **Tablas:** `clients`, `client_documents`.
- **Reglas:** unicidad `(org_id, code)` e identificación parcial; bloqueo de borrado con préstamos no liquidados; documentos en R2 con validación de magic bytes; límite `clients` verificado en backend.

#### 2.5 Préstamos y Simulador
- **Páginas:** `LoansPage`, `NewLoanPage`, `LoanDetailModal`, `LoanFormFields`, `loan-form.ts`, `SimulatorPage`.
- **API (`routes/loans.ts`, 9 endpoints):** `POST /preview`, listar/crear, `/export.xlsx`, `/:id`, `/:id/installments`, `/:id/payments`, `/:id/adjust`, `/:id/cancel`.
- **Motor:** `src/shared/finance/{schedule,allocation,late-fees,dates,money}.ts`; métodos `flat_interest`, `fixed_installment`, `declining_principal`; frecuencias diaria/semanal/quincenal/mensual/personalizada.
- **Tablas:** `loans`, `loan_schedule_versions`, `installments`, `loan_adjustments`.
- **Reglas:** reestructuración versionada, cancelación, mora con días de gracia, límite `active_loans`.
- **Pruebas:** `tests/unit/finance.test.ts` (17).

#### 2.6 Cuotas
- **Página:** `InstallmentsPage`.
- **API (`routes/installments.ts`):** listar (filtros por estado/fecha), `GET /:id`.
- **Tabla:** `installments` (importes pagados y mora acumulada por cuota).

#### 2.7 Pagos
- **Páginas:** `PaymentsPage`, `PaymentModal`.
- **API (`routes/payments.ts`):** `GET /`, `POST /`, `GET /export.xlsx`, `GET /:id`, `POST /:id/reverse`.
- **Servicio:** `services/payment-service.ts` — distribución automática con orden configurable (por defecto mora → interés → capital → comisión), abono a capital, idempotencia (`idempotencyKey`), reversión auditada (no borra), mora recalculada.
- **Tablas:** `payments`, `payment_allocations`, `payment_reversals`.
- **Pruebas:** `advance-payment.test.ts`, `financial-integrity.test.ts`, `isolation-payments.test.ts`.

#### 2.8 Cobros (Cobranza básica)
- **Página:** `CollectionsPage`.
- **API (`routes/collections.ts`, 7 endpoints):** assignments (GET/POST/PATCH), activities (GET/POST), `GET /agenda`, `GET /promises`.
- **Gate:** `requireModule('collections')`.
- **Tablas:** `collection_assignments`, `collection_activities`.
- **Estados:** asignación `active/paused/closed`; actividad `call/visit/message/promise/note`.

#### 2.9 Caja
- **Páginas:** `CashPage`, `CashHistoryPage`.
- **API (`routes/cash.ts`, 7 endpoints):** registros, caja actual, abrir, cerrar, arquear, movimientos.
- **Gate:** `requireModule('cash')`.
- **Modelo (migraciones 0016–0018):** caja independiente por cobrador (índice único `(org_id, opened_by)` WHERE open), cierre sin conteo por el cobrador y **arqueo** por propietario/admin/supervisor.
- **Tablas:** `cash_registers` (`arqued_by`, `arqued_at`), `cash_movements`.

#### 2.10 Reportes
- **Página:** `ReportsPage`, `PricingLimitsReport`.
- **API (`routes/reports.ts`):** `GET /dashboard`, `/portfolio`, `/aging`, `/payments`, `/cashflow`, `GET /export/portfolio.xlsx`.
- **Gate:** `requireModule('reports')` en portfolio/aging/payments/cashflow/export; dashboard no exige el módulo.
- **Nota:** en la escalera 0014, `reports` está incluido solo en Business (opcional $6/mes en otros).

#### 2.11 Configuración (negocio, equipo, roles, auditoría, apariencia)
- **Página:** `SettingsPage.tsx` (1.407 líneas).
- **API (`routes/organizations.ts`, 13 endpoints):** negocio actual (GET/PATCH), logo (POST/DELETE), miembros (GET/POST/invite/PATCH/DELETE), `PATCH /roles/:key/permissions`, `GET /audit`.
- **Tablas:** `organizations`, `organization_members`, `roles`, `role_permissions`, `permissions`, `settings`, `audit_logs`.
- **Funciones:** alta directa de usuarios con contraseña temporal de una sola vez; edición de permisos por rol; temas (5); modo sidebar; formato de fecha; políticas de cobro.

#### 2.12 Suscripción y Planes
- **Páginas:** `SubscriptionPage`, `PlansPage`, `PlanComparison`, `PlanChoices`, `CustomPlanBuilder`, `payment-info.ts`, `plan-catalog.ts`.
- **API (`routes/subscriptions.ts`, 16 endpoints):** current, config, invoices, billing-payments, advance-payment, upcoming, payment-method (GET/DELETE), plans, catalog, quote (POST), requests, request (POST), start-free, cancel, resume.
- **Tablas:** `plans`, `plan_limits`, `plan_modules`, `plan_addons`, `modules`, `addons`, `subscriptions`, `subscription_usage`, `subscription_events`, `subscription_requests`, `subscription_addons`, `subscription_change_history`, `usage_counters`, `invoices`, `billing_payments`.
- **Motor de límites:** `services/limits.ts` — lee plan/límites de D1, calcula consumo real, devuelve `402 plan_limit_reached`; middleware `requireWritableSubscription` bloquea escrituras si la suscripción está `expired/canceled`.

#### 2.13 Administración de plataforma
- **Páginas:** `AdminOverviewPage`, `AdminOrganizationsPage`, `AdminPlansPage`, `AdminRequestsPage`, `AdminCatalogPage`, `AdminPaymentsPage`, `AdminOrgSubscriptionPage`, `AdminLayout`.
- **API (`routes/admin.ts`, 27 endpoints):** overview, organizaciones (GET/PATCH/GET detalle), users, planes (GET/POST), catálogo (módulos/addons POST/PATCH), billing (status/attempts/upcoming/retry), billing-payments (GET/confirm), subscription-requests (GET/approve/reject), configuración de suscripción por organización, settings.
- **Gate:** `requirePlatformAdmin` (devuelve 404 a no-admins); la demo nunca entra.

#### 2.14 Webhooks y archivos
- `POST /api/webhooks/billing/:provider` — HMAC-SHA256, idempotencia, 503 si no hay secreto (`routes/webhooks.ts`).
- `GET /api/files/logo/:orgId` — descarga del logo (`routes/files.ts`).

#### 2.15 Cobro recurrente (motor interno)
- **Servicio:** `services/billing-cycle.ts` (`runBillingCycle`), con reintentos `[1,3,5]` días, idempotencia por período.
- **Proveedores:** `manual` (operativo) y `lafise` (**stub** que lanza `PaymentProviderUnavailable`, `services/payments/lafise.ts`).
- **Estado real:** el motor existe y está probado (`billing-cycle.test.ts`), pero **no hay cobro automático con tarjeta operativo**; `PAYMENTS_PROVIDER=manual`.

---

### 3. Roles y permisos (`src/shared/rbac.ts`)

| Rol | Descripción | Permisos clave |
| --- | --- | --- |
| Propietario (`owner`) | Control total, incluida facturación | Todos |
| Administrador (`admin`) | Operación diaria sin gestionar facturación | Todos menos `billing.manage` |
| Supervisor (`supervisor`) | Supervisa cartera, cobros y caja | Lectura/escritura operativa + `cash.close` |
| Cobrador (`collector`) | Gestiona visitas, cobros y registra pagos | Clientes/préstamos lectura, pagos escritura, cobros, caja propia |
| Consulta (`viewer`) | Solo lectura | Lecturas + reportes/billing lectura |

- Permisos atómicos (`clients.read`, `payments.reverse`, `cash.close`, `audit.read`, etc.).
- `effectivePermissions` descarta acciones sin la lectura de su grupo (coherencia vista → acción).
- El backend revalida siempre (`requirePermission`); los recursos de otra organización devuelven 404.

---

### 4. Matriz plan ↔ módulo (fuente: `migrations/0014_plans_2026.sql`)

| Módulo (key) | Gratis | Solo | Starter | Professional | Business | Precio suelto |
| --- | :---: | :---: | :---: | :---: | :---: | --- |
| `core` | ✓ | ✓ | ✓ | ✓ | ✓ | base |
| `clients` | ✓ | ✓ | ✓ | ✓ | ✓ | base |
| `team` | — | — | ✓ | ✓ | ✓ | $3/mes |
| `collections` | — | — | ✓ | ✓ | ✓ | — |
| `cobranza_avanzada` | — | — | opcional | ✓* | ✓* | $5/mes |
| `cash` | — | — | opcional | ✓ | ✓ | $7/mes |
| `reports` | — | — | opcional | opcional | ✓ | $6/mes |

\* `cobranza_avanzada` está asignado en el plan pero **no tiene rutas ni UI implementadas** (solo catálogo). `branches` existe como límite pero sin módulo.

---

### 5. Funcionalidades incompletas / riesgos funcionales (resumen)

1. Cobranza avanzada (rutas, GPS, WhatsApp): **solo catálogo**.
2. Sucursales: **solo límite visible**, sin módulo.
3. Roles personalizados: **no implementados** (solo edición de permisos de roles del sistema).
4. Cobro automático con tarjeta: **no operativo** (LAFISE stub).
5. Demo solo lectura bloquea `POST /api/subscriptions/quote` → el constructor "Arma tu plan" falla con 403 en la demo.
6. Copy desalineada: "15 días" en SEO vs. 14 reales; FAQ de planes dice cambio inmediato, pero requiere aprobación administrativa.

---
