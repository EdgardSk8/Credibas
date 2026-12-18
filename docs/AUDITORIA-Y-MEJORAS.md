# Auditor?a t?cnica y mejoras

> Documento consolidado de Credibas. Auditor?a funcional, financiera, de base de datos, seguridad, casos de prueba, errores y plan de correcci?n.
>
> Re?ne: `00-RESUMEN-EJECUTIVO.md`, `01-INVENTARIO-MODULOS.md`, `02-AUDITORIA-FUNCIONAL.md`, `03-AUDITORIA-FINANCIERA.md`, `04-AUDITORIA-BASE-DATOS.md`, `05-AUDITORIA-SEGURIDAD.md`, `06-CASOS-DE-PRUEBA.md`, `07-ERRORES-ENCONTRADOS.md`, `08-FUNCIONALIDADES-FALTANTES.md`, `09-PLAN-DE-CORRECCION.md`, `10-INFORME-FINAL.md`, `CREDIBAS_MEJORAS.md`.

---

<!-- Fuente original: docs/auditoria/00-RESUMEN-EJECUTIVO.md -->

## 00 — Resumen ejecutivo

**Proyecto:** CrediBas (SaaS de gestión de créditos, cartera, cobros y caja)
**Fecha de auditoría:** 2026-12-18
**Tipo:** auditoría integral de solo lectura (QA funcional, financiero, datos, seguridad y SaaS)
**Alcance de esta fase:** inventario y revisión estática de `src/`, `migrations/`, `tests/`, `docs/`; ejecución de la batería automatizada existente (`vitest`), `typecheck` y `lint`; verificación matemática independiente con un script temporal fuera del repositorio (esbuild + Node). **No se modificó código, esquema, datos ni configuración.**

---

### 1. Qué es CrediBas (evidencia)

Aplicación SaaS multiempresa para prestamistas y financieras pequeñas: clientes, préstamos con calendario de amortización, pagos/abonos, gestión de cobranza, caja + arqueo, reportes y suscripción por planes/módulos.

- Frontend: React 19 + Vite 8 + TanStack Query + React Router ([package.json](../../package.json)).
- Backend: Cloudflare Worker con Hono 4 ([src/worker/app.ts](../../src/worker/app.ts)).
- Datos: Cloudflare D1 (SQLite) con 20 migraciones ([migrations/](../../migrations)).
- Archivos: Cloudflare R2 (`FILES`) para logos, documentos de cliente y comprobantes de pago.
- Cola/trabajos: Cloudflare Queues + Cron (`*/15 * * * *` y `0 13 * * *`).
- Cálculo financiero: `src/shared/finance/` (Decimal.js), con pruebas unitarias propias.
- API: ~139 handlers HTTP documentados por inspección de `src/worker/routes/*.ts`.

### 2. Módulos encontrados (resumen)

| Módulo | Implementación real | Evidencia |
| --- | --- | --- |
| Sitio público + SEO + demo | Sí | `src/worker/routes/public.ts`, `src/client/modules/public/*`, `src/shared/seo-routes.mjs` |
| Autenticación/sesiones | Sí | `routes/auth.ts`, `services/auth-service.ts`, `lib/passwords.ts`, `repositories/sessions.ts` |
| Panel (dashboard) | Sí | `routes/reports.ts`, `repositories/reports.ts`, `DashboardPage.tsx` |
| Clientes (+ documentos R2) | Sí | `routes/clients.ts` (15 endpoints), `ClientDetailModal.tsx` |
| Préstamos + calendario | Sí | `routes/loans.ts`, `services/loan-service.ts`, `shared/finance/schedule.ts` |
| Simulador | Sí | `routes/loans.ts` (`POST /preview`), `SimulatorPage.tsx` |
| Cuotas | Solo consulta | `routes/installments.ts` (GET) |
| Pagos/abonos/reversión (+ imagen de comprobante) | Sí | `routes/payments.ts`, `services/payment-service.ts`, migración `0020_payment_reference_image.sql` |
| Cobros (agenda/asignaciones/gestiones) | Sí | `routes/collections.ts`, `CollectionsPage.tsx` |
| Caja (apertura/cierre/movimientos/arqueo/reversión de arqueo) | Sí | `routes/cash.ts`, `repositories/cash.ts`, migraciones 0016–0018 |
| Reportes + export XLSX | Sí | `routes/reports.ts`, `lib/xlsx.ts` |
| Configuración (negocio, equipo, roles, auditoría, apariencia) | Sí | `routes/organizations.ts`, `SettingsPage.tsx` |
| Suscripción, planes, módulos, addons, cotizador | Sí | `routes/subscriptions.ts`, `services/pricing.ts`, `services/billing-cycle.ts` |
| Panel de administración de plataforma | Sí | `routes/admin.ts` (27 endpoints) |
| Webhooks de facturación | Sí (firma HMAC) | `routes/webhooks.ts` |

Detalle completo en [01-INVENTARIO-MODULOS.md](./01-INVENTARIO-MODULOS.md).

### 3. Pruebas ejecutadas en esta fase

| Comando / prueba | Resultado |
| --- | --- |
| `npm run typecheck` | ✅ 0 errores |
| `npm run lint` | ✅ 0 errores/avisos |
| `npm test` (Vitest + `@cloudflare/vitest-plugin`, D1/R2/Queues aislados en memoria) | ✅ **18 archivos, 84 pruebas aprobadas** |
| Escenario matemático independiente (script temporal en `%TEMP%`, fuera del repo) | ✅ Coincidencias en interés plano, cuota fija (francesa), capital constante, mora simple y reparto de pagos |
| Revisión estática de rutas, permisos, middlewares, esquema SQL y pruebas | ✅ realizada (ver docs 02–05) |

### 4. Hallazgos críticos y altos

| Código | Prioridad | Hallazgo | Estado |
| --- | :---: | --- | --- |
| DEP-001 | 🔴 P0 | Dos orígenes productivos desincronizados (`workers.dev` vs `pages.dev`); CSP y `APP_URL`/canonical no coinciden | Abierto (evidencia de auditoría previa en vivo, no re-ejecutada) |
| BILL-001 | 🔴 P0 | Cobro recurrente de suscripciones no automatizado: proveedor LAFISE es un stub; `PAYMENTS_PROVIDER: "manual"` | Abierto |
| FUNC-001 | 🟠 P1 | No existe flujo de solicitud de crédito, evaluación ni aprobación; `createLoanForOrganization` crea el préstamo directamente `active` | Abierto (brecha funcional de negocio) |
| FIN-001 | 🟠 P1 | La mora se recalcula (`late_fee_accrued_cents = f(saldo actual, días)`) y se aplica a la cuota total, no solo capital; regla de negocio no confirmada | Abierto — requiere definición de negocio |
| DOC-001 / CI-001 / OPS-001 / ENV-001 | 🟠 P1 | Documentación comercial desactualizada; CI no cubre rama `preview`; pendientes de lanzamiento (2FA, pentest, backups probados, legal); aislamiento de staging no confirmado | Abiertos (evidencia de auditoría previa) |

Hallazgos medios/bajos y detalle en [07-ERRORES-ENCONTRADOS.md](./07-ERRORES-ENCONTRADOS.md).

### 5. Funcionalidades faltantes relevantes (P4)

Sin flujo formal de solicitudes/evaluación de crédito; modalidades incompletas (p. ej. quincenal dos veces al mes, bimestral, trimestral, semestral, anual, pago único/balloon, interés compuesto, períodos de gracia de capital, condonación, refinanciamiento); 2FA; prueba de backups/DR; exportación/portabilidad de datos. Lista argumentada en [08-FUNCIONALIDADES-FALTANTES.md](./08-FUNCIONALIDADES-FALTANTES.md).

### 6. Reglas financieras que necesitan validación humana

1. Base de cálculo de mora (¿cuota total o solo capital? ¿recalcular o acumular?). Ver FIN-001 y [03-AUDITORIA-FINANCIERA.md](./03-AUDITORIA-FINANCIERA.md).
2. Tasa "anualizada" nominal (`periódica × periodosPorAño`) para interés plano; no es tasa efectiva. Definir cómo se informa al cliente (FIN-002).
3. Convención de mora ante pagos parciales / mora ya pagada.
4. Política de redondeo y última cuota (verificado implementado: último pago ajusta centavos).
5. Política de gracia (hoy `grace_days` solo retrasa mora, no capital).

### 7. Conclusión de preparación

CrediBas tiene un **núcleo financiero bien construido y verificable** (centavos enteros, `Decimal.js`, calendarios auditables con capital exacto, reparto configurable, idempotencia, auditoría, aislamiento por `org_id` probado, cabeceras de seguridad, CSRF por origen, PBKDF2, límites por plan, demo de solo lectura en servidor). No es un “mock”: las funcionalidades auditadas tienen persistencia y pruebas automatizadas.

Sin embargo, **no está listo para operar como SaaS financiero comercial sin trabajo previo**: cobro recurrente real no implementado (P0), riesgo de despliegue en dos hosts (P0), ausencia de flujo de originación/evaluación de crédito (P1 funcional), reglas de mora/tasa pendientes de definición formal (P1/P2), y pendientes operativos/seguridad de lanzamiento (P1). La preparación real es **apta para piloto controlado con onboarding manual** (facturación manual y acompañamiento), no para autoservicio a escala.

Detalle de evidencia, supuestos y riesgos en [10-INFORME-FINAL.md](./10-INFORME-FINAL.md).

---

<!-- Fuente original: docs/auditoria/01-INVENTARIO-MODULOS.md -->

## 01 — Inventario de módulos y funcionalidades

**Método:** inspección de `src/client/modules`, `src/worker/routes`, `src/worker/repositories`, `src/worker/services`, `src/shared`, `migrations/` y `tests/`. Cada entrada se clasifica como **implementado**, **parcial**, **solo lectura** o **previsto/no implementado**.

### 1. Aplicación web (frontend)

Rutas de la SPA en `src/client/app/App.tsx`:

| Área | Pantallas / componentes | Estado |
| --- | --- | --- |
| Público | Landing, Precios, Funciones, Contacto, Legal, 404 (`modules/public/*`) | Implementado |
| Autenticación | Login, Registro, Onboarding, Verificar correo, Olvidé/Reset contraseña, Invitación (`modules/auth/*`) | Implementado |
| Panel | Dashboard KPIs + gráficas + próximos vencimientos + pagos recientes (`modules/dashboard/*`) | Implementado |
| Clientes | Listado, detalle (préstamos, documentos, referencias, notas), formulario crear/editar (`modules/clients/*`) | Implementado |
| Préstamos | Listado, detalle con calendario y pagos, modal Nuevo préstamo con vista previa (`modules/loans/*`) | Implementado |
| Simulador | Cálculo de cuota/calendario (`SimulatorPage.tsx`) | Implementado |
| Cuotas | Listado global y detalle (`modules/installments/InstallmentsPage.tsx`) | **Solo lectura** (sin acciones de escritura) |
| Pagos | Listado, detalle con distribución y comprobante, Registrar pago (filtros Usuario→Préstamo, tipo pago, imagen de referencia), Revertir pago (`modules/payments/*`) | Implementado |
| Cobros | Agenda, Asignaciones (asignar cobrador), Gestiones (`modules/collections/*`) | Implementado |
| Caja | Resumen KPIs, Cajas, Historial, modales Abrir/Cerrar/Arquear/Movimiento manual, modal Detalle de caja (arqueo teórico vs real, reversión de arqueo, filtros de cobros) | Implementado |
| Reportes | Cartera, vencimientos/aging, pagos, flujo de caja, exportación XLSX, reporte de límites de plan | Implementado |
| Configuración | Negocio, preferencias, equipo/miembros, roles/permisos, auditoría, tema/apariencia, logo | Implementado |
| Suscripción | Plan actual, catálogo, comparador, planes anuales/mensuales, solicitudes, facturas, métodos de pago, cotizador, constructor de plan personalizado | Implementado |
| Administración | Overview, organizaciones, planes, catálogo, usuarios, pagos, solicitudes, suscripción por organización (`modules/admin/*`) | Implementado |
| Notificaciones | Campana + marcar leídas (`routes/notifications.ts`) | Implementado |

### 2. API REST (139 handlers, `src/worker/routes`)

| Archivo | Endpoints principales | Observación |
| --- | --- | --- |
| `auth.ts` (14) | register, login, logout, me, verify-email-code, resend-verification, forgot/reset/change-password, sessions (list/delete/revoke-others), switch-org, invitations | PBKDF2-SHA256, sesiones en D1, revocación |
| `organizations.ts` (13) | crear/listar/ver/actualizar negocio, logo (R2), miembros (crear/invitar/editar/remover), permisos por rol, auditoría | Multi-org: una sesión puede cambiar de org (`/api/auth/switch-org`) |
| `clients.ts` (15) | CRUD, export XLSX, documentos (listar/subir/ver/renombrar/borrar), meta límites | Documentos en R2, límite de almacenamiento |
| `loans.ts` (12) | preview, listar, crear, export XLSX, detalle, cuotas, pagos, ajustar (reestructurar), cancelar | Alta directa en estado `active` (no hay solicitud/aprobación) |
| `installments.ts` (2) | listar cuotas, ver cuota | Solo GET |
| `payments.ts` (8) | listar, crear (pago o abono a capital), export, detalle, imagen de referencia (GET/POST), revertir | Idempotencia por `idempotencyKey` |
| `collections.ts` (6) | asignaciones (listar/crear/actualizar), gestiones (listar/crear), agenda, promesas | Cobranza básica |
| `cash.ts` (9) | cajas (listar/actual), abrir, cerrar, arquear, **revertir arqueo**, movimientos (listar/crear) | Caja por cobrador; arqueo por propietario/supervisor |
| `reports.ts` (6) | dashboard, cartera, aging, pagos, flujo, export cartera | Reportes en SQL |
| `subscriptions.ts` (16) | actual, config, invoices, billing-payments, advance-payment, upcoming, payment-method, plans, catalog, quote, requests, request, start-free, cancel, resume | Motor de suscripción y facturación |
| `admin.ts` (27) | overview, organizaciones, usuarios, planes, catálogo, addons, billing (status/attempts/upcoming/retry/confirm), billing-payments, subscription-requests, invoices, config, settings | Solo `isPlatformAdmin`; demo bloqueada |
| `webhooks.ts` (1) | `POST /billing/:provider` con firma HMAC-SHA256 e idempotencia por `providerRef` | Verificado en código |
| `public.ts` (6) | health, config, demo, plans, exchange-rate, contact (Turnstile) | Sin autenticación |
| `files.ts` (1) | `GET /logo/:orgId` | Logo público |
| `notifications.ts` (3) | listar/marcar leída/marcar todas | Generadas por jobs |

### 3. Servicios de dominio (`src/worker/services`)

- `auth-service.ts`: registro, verificación por código, login con límite de intentos, recuperación de contraseña, invitaciones.
- `loan-service.ts`: creación de préstamo + calendario (siempre `active`), reestructuración (`adjustLoan`, nueva versión de calendario), cancelación (`cancelLoan`), desembolso en caja abierta si moneda coincide.
- `payment-service.ts`: cálculo de mora por cuota (`accrueLateFees`) y registro de pagos (regular o abono a capital), distribución con orden configurable por organización, reversión.
- `limits.ts`: límites por plan (usuarios, clientes, préstamos activos, almacenamiento, cobradores), módulos activos, bloqueo de escritura si suscripción no escribible.
- `pricing.ts` / `billing-cycle.ts` / `subscription-config.ts`: cotizador, ciclo de facturación, generación de facturas/vencimientos, configuraciones personalizadas.
- `payments/lafise.ts`: proveedor LAFISE **stub** (lanza `PaymentProviderUnavailable`). `payments/manual.ts`: confirmación manual.
- `emails.ts` / `mailer.ts`: correos transaccionales (proveedor `relay`/console según entorno).
- `turnstile.ts`: verificación Cloudflare Turnstile en contacto/demo.

### 4. Trabajos programados y colas (`src/worker/jobs`)

- `maintenance.refresh-overdue`: recalcula mora y marca cuotas vencidas.
- `notifications.installment-reminders` y `notifications.overdue-digest`: recordatorios y digest de vencidas.
- `cleanup.tokens`: limpieza de tokens/expirados.
- `billing.expire-subscriptions` y `billing.charge-due`: expiración y cobro de suscripciones (cobro depende del proveedor).

### 5. Base de datos (20 migraciones, `migrations/`)

Núcleo: `users`, `sessions`, `email_verifications`, `password_resets`, `login_attempts`, `rate_limits`, `organizations`, `permissions`, `roles`, `role_permissions`, `organization_members`, `invitations`, `plans`, `plan_limits`, `plans/modules/addons`, `subscriptions`, `subscription_usage`, `subscription_events`, `invoices`, `billing_payments`, `subscription_requests`, `payment_methods`, `clients`, `client_documents`, `loans`, `loan_schedule_versions`, `installments`, `loan_adjustments`, `payments`, `payment_allocations`, `payment_reversals`, `cash_registers`, `cash_movements`, `collection_assignments`, `collection_activities`, `notifications`, `audit_logs`, `exchange_rates`, `settings`, `sequences`.
Extensiones recientes: `0019` retira módulos no implementados; `0020` agrega `reference_image_key/type/size_bytes` en `payments`.

### 6. Módulos previstos/no implementados explícitamente

- **`cobranza_avanzada`**: catálogo existente pero sin rutas que la usen; fue retirada de planes en `0019` (ver docs `PLANES-Y-MODULOS.md` y `CREDIBAS_MEJORAS.md`).
- **Sucursales**: sin entidad ni módulo; límite retirado en `0019`.
- **Solicitudes de crédito / originación**: no existe tabla ni endpoints.
- **Proveedor de cobro automático (LAFISE)**: interfaz definida, adaptador sin implementar.

### 7. Pruebas existentes

18 archivos Vitest, 84 pruebas: unit (`finance`, `pricing`, `format`, `file-type`) y worker (`advance-payment`, `billing-cycle`, `cash-arqueo-revert`, `cash-collectors`, `catalog`, `custom-plan`, `demo-mode`, `email-verification`, `financial-integrity`, `isolation-payments`, `members`, `payment-reference-image`, `plan-enforcement`, `xlsx`).

---

<!-- Fuente original: docs/auditoria/02-AUDITORIA-FUNCIONAL.md -->

## 02 — Auditoría funcional (módulo por módulo)

**Tipo de evidencia:** lectura de código, esquema y pruebas automatizadas. No se ejecutaron pruebas destructivas ni modificación de datos. Donde no hubo ejecución se indica “revisión estática”.

### 1. Clientes
- **Implementado:** CRUD (`routes/clients.ts`), identificación, teléfono validado (`PhoneField`, `validation.ts`), referencias, notas, estado (`active/inactive/blocked`), documento + subida a R2 con validación de firma mágica (`sniffFileType`), cuota de almacenamiento (`services/limits.ts`), export XLSX, historial de préstamos/pagos en detalle.
- **Evidencia:** `clientInputSchema`, `createClientDocument`, `getOrgUsage` (suma `client_documents.size_bytes`), pruebas `xlsx`, `file-type`.
- **Brechas/observaciones:** no hay detección de duplicados por identificación/nombre (no se vio restricción única por `identification`); documentos de cliente no cifrados aparte (R2 privado por ruta); sin portal de cliente.
- **Clasificación:** funciona; duplicados = P4/P3 (política de negocio).

### 2. Productos crediticios / Solicitudes de crédito
- **No existe** catálogo de productos con tasas/plazos predefinidos ni flujo de solicitud/evaluación/aprobación. El préstamo se crea directamente con parámetros libres (`loanInputSchema`) y pasa a `active` (`loan-service.ts`).
- **Impacto:** una financiera real suele necesitar originación, evaluación de capacidad de pago y autorización. Clasificado como **brecha funcional** (FUNC-001), no bug.

### 3. Préstamos y calendario
- **Implementado:** creación con `principalCents` entero, `interestRateBps`, 3 métodos (`flat_interest`, `fixed_installment`, `declining_principal`), 5 frecuencias (`daily`, `weekly`, `biweekly`, `monthly`, `custom` con `customDays`), `firstDueDate >= disbursementDate`, comisión total repartida por cuota, mora diaria y días de gracia, notas, idempotencia por clave, límites de plan (`active_loans`), bloqueo de cliente `blocked`, desembolso automático como egreso de caja si hay caja abierta y misma moneda.
- **Calendario:** `generateSchedule` valida rangos (cuotas 1–520, tasa 0–100%, capital ≥ 0), garantiza suma de capital exacta y saldo final 0; versión de calendario (`loan_schedule_versions`); ajuste/reestructuración sobre saldo insoluto sin reescribir cuotas pagadas (`adjustLoan`); cancelación auditada (`cancelLoan`).
- **Frecuencias no implementadas:** dos veces al mes (quincenal calendario), bimestral, trimestral, semestral, anual y pago único al vencimiento (aunque `custom` con días puede aproximar algunas).
- **Métodos no implementados:** interés compuesto, interés sobre saldo insoluto con cuota variable distinta a capital constante (se tiene capital constante = “declining”), pagos de solo interés con capital al vencimiento (balloon), tasa variable, período de gracia de capital (hoy `grace_days` solo afecta mora).
- **Observaciones:** “declining_principal” es capital constante (alemán) con interés sobre saldo inicial del período; “fixed_installment” es cuota fija (francés); “flat_interest” es interés simple sobre capital original × n. Nombres y fórmulas documentados en `docs/FINANCIAL-CALCULATIONS.md`.

### 4. Cuotas
- **Implementado:** listado y detalle (solo GET en `routes/installments.ts`), estados (`pending/partial/paid/overdue/restructured/cancelled`), recálculo de vencidas/mora por job y por registro de pago (`accrueLateFees`).
- **Limitación:** no hay acciones manuales sobre cuotas (condonar mora, marcar vencida manual, reprogramar cuota individual). Funcionalidad P4.

### 5. Pagos y abonos
- **Implementado:** registro de pago (regular o abono a capital) con `idempotencyKey`, monto entero > 0, método, fecha, referencia, notas; rechazo de sobrepago contra saldo insoluto; distribución por cuotas más antiguas primero con orden configurable por organización (por defecto mora → interés → capital → comisión); abono a capital sin tocar intereses/mora; reversión auditada con motivo obligatorio que reabre cuotas y registra `payment_reversals`; movimiento de caja asociado (ingreso si efectivo y caja abierta); imagen de comprobante opcional (JPG/PNG/WEBP ≤ 512 KB tras comprimir en cliente; firma mágica en servidor; cuota de almacenamiento; auditoría; endpoint autenticado).
- **Verificado por pruebas:** `advance-payment`, `financial-integrity`, `isolation-payments`, `payment-reference-image`, `cash-collectors`; pruebas unitarias de `allocatePayment` / `allocateExtraPrincipal`.
- **Riesgo abierto (P2):** condición de carrera en pagos simultáneos (lectura de saldo y escritura en batch sin compare-and-set). Ver 07-ERRORES `PAY-001`.

### 6. Mora y cartera vencida
- **Implementado:** `calculateLateFeeCents` = saldo insoluto × tasa diaria × (días de atraso − gracia), redondeo HALF_UP a centavos; se guarda `late_fee_accrued_cents`; job `maintenance.refresh-overdue` y recálculo en cada pago; aging/vencidas en reportes.
- **Regla no confirmada (P1/P2):** base = `total_cents − pagado (capital+interés+comisión)` (incluye interés y comisión, no solo capital), y el valor se **recalcula** cada vez (no se acumula) por lo que un pago parcial puede reducir la mora histórica. Requiere definición de negocio (FIN-001).

### 7. Cobranza
- **Implementado:** asignaciones (por cliente y opcional préstamo, cobrador activo), actualización, agenda por días (7/15/30) con cuotas vencidas/próximas, gestiones (llamada/visita/mensaje/promesa/nota) con resultado, notas, promesa (monto/fecha), filtrado de asignaciones activas del cobrador, notificaciones por jobs.
- **Brechas:** sin rutas/GPS, sin WhatsApp/recordatorios automáticos al cliente (solo notificaciones internas/digest), sin métricas de efectividad del cobrador, sin reasignación masiva. P4.

### 8. Caja, arqueo y movimientos
- **Implementado:** cajas por cobrador (una abierta por usuario), apertura, cierre por el dueño de la caja, arqueo por propietario/supervisor (no cobrador), diferencia esperado vs contado, **reversión de arqueo** (nuevo, auditada), movimientos manuales (ingreso/egreso, categorías), detección de caja abierta por usuario, restricción por rol, historial de cajas, modal de detalle con `Teórico / Real / Diferencia` (inputs de solo lectura) y cobros filtrables por fecha con atajo “Hoy”.
- **Verificado:** pruebas `cash-collectors`, `cash-arqueo-revert`; además arqueo usa `computeRegisterBalance` cuando `expected_balance_cents` es nulo (corrección reciente).
- **Observación:** cajas con moneda distinta a la del movimiento no reciben desembolsos automáticos (comportamiento deliberado).

### 9. Reportes y contabilidad
- **Implementado:** dashboard (cartera pendiente, capital colocado, cobrado hoy, vencidas, gráficas, próximos vencimientos, pagos recientes), cartera, aging por rangos, pagos por período, flujo de caja, export XLSX, reporte de límites del plan.
- **Cobertura contable:** no hay libro mayor, asientos, balance general ni estado de resultados; “contabilidad” es de gestión (cobros/pagos/mora/caja). P4.
- **Revisión estática:** los reportes se calculan con SQL sobre cuotas/pagos/movimientos; consistencia verificada en pruebas `financial-integrity` (saldos y distribución), no se encontró una fuente de ingresos flotante.

### 10. Usuarios, roles y permisos
- **Implementado:** 5 roles plantilla (`owner`, `admin`, `supervisor`, `collector`, `viewer`), 26 permisos por módulo (`src/shared/rbac.ts`), `requirePermission` por endpoint, `requireModule` por plan, permisos efectivos coherentes vista→acción (`effectivePermissions`), edición de permisos por rol en ajustes, auditoría de accesos, sesiones revocables, verificación de correo y código, límite de intentos.
- **Pruebas:** `members`, `plan-enforcement`, `isolation-payments`, `demo-mode`, `email-verification`.
- **Limitación:** no roles personalizados (solo plantillas + edición de permisos de plantilla). P4.

### 11. SaaS, multitenencia, planes y suscripciones
- **Implementado:** organizaciones aisladas por `org_id` en todas las consultas revisadas, `organization_members` con roles por org, `switch-org`, `requireModule` y límites (`users`, `clients`, `active_loans`, `storage_mb`, `collectors`), suscripción con estados, pruebas gratis, planes mensual/anual, addons, plan personalizado por objetivos (`custom_limits_json`), facturas, pagos (manual), cotizador, solicitudes de cambio, bloqueo de escritura cuando suscripción no escribible, expiración por cron.
- **P0 abierto:** proveedor de cobro automático no implementado (LAFISE stub), `PAYMENTS_PROVIDER: "manual"`; renovación depende de confirmación administrativa.
- **Pruebas:** `plan-enforcement`, `custom-plan`, `catalog`, `billing-cycle`, `demo-mode`, `cash-*`.

### 12. Administración de plataforma y webhooks
- **Implementado:** panel admin (organizaciones, usuarios, planes, catálogo, addons, solicitudes, pagos de facturación, configuración, intentos de cobro con reintento), protección `requirePlatformAdmin`, exclusión de demo; webhook de facturación con HMAC-SHA256, idempotencia por `providerRef`, validación de importe contra factura y auditoría.
- **Observación:** al no existir proveedor real, el flujo de webhook no tiene emisor en operación (probado solo por código; no hay prueba automática de webhook en `tests/`).

### 13. Módulos fuera de alcance de ejecución
- `cobranza_avanzada` y `sucursales`: anunciadas antes; **retiradas con `0019_retire_unimplemented_modules.sql`** (resuelto en iteración previa).

### 14. Conclusión funcional
Los módulos operativos (clientes, préstamos, pagos, caja, reportes, suscripción manual, admin) cumplen flujos de extremo a extremo con persistencia y auditoría. Las carencias relevantes son de **producto** (originación, modalidades, condonación/refinanciamiento), **cobro automático** y algunas reglas financieras por definir; no se encontraron pantallas que existan sin implementación en las áreas auditadas, a excepción de lo retirado en `0019`.

---

<!-- Fuente original: docs/auditoria/03-AUDITORIA-FINANCIERA.md -->

## 03 — Auditoría financiera (fórmulas, amortización, mora y resultados)

**Prioridad:** máxima. **Método:** lectura de `src/shared/finance/*` y servicios que las usan; ejecución independiente de escenarios con un script temporal fuera del repositorio (esbuild + Node 24 + Decimal.js); contraste con cálculos hechos aparte; ejecución de `tests/unit/finance.test.ts`.

---

### 1. Unidades y redondeo (verificado)

- Importes en **enteros de centavos** (`principalCents`, `amountCents`, …); sin coma flotante en persistencia.
- Aritmética con `decimal.js` (precisión 28, `ROUND_HALF_UP`), redondeo a entero una vez por componente (`money.ts`, `schedule.ts`, `late-fees.ts`).
- Reparto de residuos: `divideCents(total, n)` asigna el +1 a las primeras cuotas (p. ej. 1000/3 = [334, 333, 333]; comisión 1000/3 = [334, 333, 333]).
- Fechas: `YYYY-MM-DD` con validación real de calendario (`parseDateOnly`), suma en UTC, `addMonths` ajusta al último día del mes (31/01→28/02; año bisiesto 31/01/2028→29/02/2028).

### 2. Fórmulas implementadas

Archivo: `src/shared/finance/schedule.ts`

| Método (`amortizationMethod`) | Fórmula | Notas |
| --- | --- | --- |
| `flat_interest` | Interés total = `P × r × n` (simple, sobre capital original); cuota = `P/n + interés/n + comisión/n` | r = `interestRateBps / 10000` por período; el capital se reparte por `divideCents` |
| `fixed_installment` | Cuota = `P × r / (1 − (1+r)^(−n))` (anualidad francesa); interés = saldo × r; capital = cuota − interés; última cuota liquida saldo | Si r=0 deriva a capital constante; lanza `negative_amortization` si la cuota no cubre intereses |
| `declining_principal` | Capital constante = `P/n`; interés = saldo insoluto × r; cuota decreciente (alemán) | Interés calculado sobre saldo inicial del período |

- `annualizedRateBps = round(r × periodsPerYear(frecuencia) × 10000)` es una **tasa nominal anualizada**, no TEA/efectiva (ver hallazgo FIN-002).
- `feeCents` se reparte entre cuotas; total a pagar = capital + interés + comisión; la suma de capital de las cuotas es exactamente `P` y `balanceCents` termina en 0.
- Frecuencias en `dates.ts`: `daily`(+1d), `weekly`(+7d), `biweekly`(+14d), `monthly`(+1 mes con clamp fin de mes), `custom`(+N días). `periodsPerYear`: 365, 52, 26, 12, 365/N.

Archivo: `src/shared/finance/late-fees.ts`

- `calculateLateFeeCents`: `saldo_insoluto × (dailyBps/10000) × (días_entre_vencimiento_y_fecha − graceDays)`, con `saldo_insoluto = max(0, totalCents − paidCents)`, 0 si no supera la gracia. Mora **simple** (no capitaliza).
- En `payment-service.ts` (`accrueLateFees`) el `paidCents` usado es `paid_principal + paid_interest + paid_fee` (no incluye `paid_late_fee`) y el resultado se **asigna** a `late_fee_accrued_cents` (recalculo, no acumulación aditiva).

Archivo: `src/shared/finance/allocation.ts`

- `allocatePayment`: orden por defecto **mora → interés → capital → comisión**, cuotas ordenadas por vencimiento ascendente; devuelve `appliedCents` y `unappliedCents`.
- `allocateExtraPrincipal`: reduce solo capital de las cuotas abiertas (pending/partial/overdue), sin recalcular el calendario (decisión documentada como posterior y auditada).
- El orden es configurable por organización (`settings.allocationOrder`).

### 3. Escenarios independientes ejecutados (script temporal, 2026-12-18)

Resultados del contraste (valores propios vs. app):

| Escenario | Cálculo independiente esperado | Resultado de CrediBas | Veredicto |
| --- | --- | --- | --- |
| Flat: P=C$10,000.00 (1,000,000), 5% mensual, 10 cuotas | Interés total = 1,000,000 × 0.05 × 10 = **500,000**; cuota única 150,000 | totalInterest 500,000; totalToPay 1,500,000; cuotas todas 150,000; suma capital 1,000,000; saldo final 0 | ✅ correcto |
| Cuota fija (francés): P=5,000,000, 4.5% mensual, 12 | Cuota = `P·i/(1−(1+i)^−12)` = **548,331** | Cuotas 548,331 (11) + última 548,330; interés total 1,579,971; total 6,579,971; capital exacto; saldo final 0 | ✅ correcto (última ajusta 1 centavo) |
| Capital constante: P=1,200,000, 10% quincenal, 6 | Capital 200,000 c/u; intereses 120,000 → 20,000 | [200000×6]; intereses [120000,100000,80000,60000,40000,20000]; total interés 420,000 | ✅ correcto |
| Cuota fija con tasa 0% | Capital constante sin interés | Intereses [0…]; capital 200,000 c/u; total 1,200,000 | ✅ correcto |
| Fechas: 31/01/2026+1m; 31/03+1m; bisiesto | 28/02/2026; 30/04/2026; 29/02/2028 | 2026-02-28; 2026-04-30; 2028-02-29; `addMonths('2028-02-29', 12)`=2029-02-28 | ✅ correcto |
| Frecuencias: weekly, custom 10 días | 25/12/2026; 28/12/2026 | 2026-12-25; 2026-12-28 | ✅ correcto |
| Pago 50,000 sobre cuota con mora 2,000, interés 10,000, capital 90,000 | Mora 2,000; interés 10,000; capital 38,000 | Línea: {lateFee 2000, interest 10000, principal 38000}; aplicado 50,000; remanente 0 | ✅ correcto |
| Orden configurable [principal, interés, comisión, mora] | Todo a capital | {principal 50,000, resto 0} | ✅ correcto |
| Sobrepago 200,000 sobre deuda 102,000 | Aplica 102,000; remanente 98,000 | overApplied 102,000; overUnapplied 98,000 | ✅ correcto (y la API rechaza el sobrepago antes) |
| Mora: 100,000 con 40,000 pagado, 0.5%/día, venc. 01/11, corte 11/11, gracia 2 | 60,000 × 0.005 × 8 = **2,400** | 2,400 | ✅ correcto |
| Mora dentro de gracia (3 días) | 0 | 0 | ✅ correcto |
| Comisión 1,000 entre 3 cuotas | [334, 333, 333] | [334, 333, 333]; total fee 1,000 | ✅ correcto |
| Frecuencia diaria, 10 cuotas | Fechas consecutivas | 01/12/2026 … 10/12/2026 | ✅ correcto |

**Nota de alcance:** los escenarios se ejecutaron con el paquete compilado de `src/shared/finance` mediante esbuild en `%TEMP%`; no se tocó el repositorio. La ejecución de flujos completos con D1 se cubre por `tests/worker/*`.

### 4. Hallazgos financieros

#### FIN-001 (P1/P2) — Regla de mora a confirmar
- **Evidencia:** `payment-service.ts` → `accrueLateFees` recalcula `late_fee_accrued_cents = f(total − pagado, días, gracia)` en cada paso; el saldo base es la **cuota total** (capital + interés + comisión), no solo capital.
- **Impacto:** (a) si el negocio define mora sobre capital, el monto es mayor al debido; (b) un pago parcial posterior reduce retroactivamente la mora de todos los días transcurridos (porque se recalcula sobre el nuevo saldo) en vez de conservar lo devengado; (c) pagar la mora no reduce la base (correcto si no capitaliza, pero debe documentarse).
- **Recomendación:** decisión de negocio + documentar en contrato; si se elige “mora devengada acumulativa”, guardar por día/transición o congelar al recibir pagos.
- **Pruebas:** unit `finance.test.ts` y escenario independiente avalan la fórmula *actual*; no valida la política.

#### FIN-002 (P2) — Tasa anualizada nominal
- **Evidencia:** `schedule.ts` → `annualizedRateBps = round(r × periodsPerYear × 10000)`.
- **Impacto:** para interés plano (flat) la tasa efectiva anual es mayor que la nominal mostrada; si se comunica como “tasa anual” puede inducir a error regulatorio/comercial.
- **Recomendación:** mostrar “tasa periódica” y “nominal anual” explícitamente o calcular TEA/IRR por flujo; definir tratamiento legal Nicaragua.

#### FIN-003 (P2) — Mora por días calendario y feriados
- **Evidencia:** `diffDays` usa días calendario exactos, sin días hábiles ni feriados; vencimiento en fin de semana no se traslada.
- **Recomendación:** confirmar convención de días y tratamiento de fines de semana/feriados (el sistema es consistente con la convención actual).

#### FIN-004 (P4) — Funciones financieras ausentes
- Sin interés compuesto, sin pago único/balloon, sin período de gracia de capital, sin tasa variable, sin condonación de mora/interés, sin refinanciamiento con liquidación del préstamo anterior, sin tabla de amortización por días (solo por períodos). Ver 08-FUNCIONALIDADES-FALTANTES.

### 5. Conclusión financiera
Las fórmulas implementadas son **matemáticamente correctas y reproducibles** para lo que dicen implementar (interés simple plano, anualidad francesa, capital constante, mora simple y distribución de pagos). Los riesgos son de **política/regulación y cobertura de producto**: falta validación de negocio sobre la base/recalculo de mora, el carácter nominal de la tasa anualizada, y modalidades no implementadas. No se detectaron errores de centavos ni pérdida de capital en los escenarios probados.

---

<!-- Fuente original: docs/auditoria/04-AUDITORIA-BASE-DATOS.md -->

## 04 — Auditoría de base de datos, integridad y consistencia

**Motor:** Cloudflare D1 (SQLite distribuido). **Esquema:** 20 migraciones (`migrations/0001…0020`). **Revisión:** lectura de definiciones SQL y de los repositorios que escriben/leen. **No se ejecutaron migraciones ni cambios.**

---

### 1. Tablas y organización

#### Núcleo de identidad y plataforma (`0001_core.sql`, `0002_seed.sql`)
- `users`, `sessions`, `email_verifications`, `password_resets`, `login_attempts`, `rate_limits`, `invitations`.
- `organizations`, `organization_members` (rol por miembro), `roles`, `permissions`, `role_permissions`, `settings` (por org), `audit_logs`, `sequences`, `exchange_rates`.

#### SaaS / suscripción (`0004`, `0005`, `0006`, `0007`, `0010`, `0012`, `0013`, `0014`)
- `plans`, `plan_limits`, `modules`, `addons`, `plan_modules`, `plan_addons` (catálogo y asignación).
- `subscriptions` (plan, ciclo, estado, `custom_limits_json`, `plan_id`, periodo/gracia), `subscription_usage`, `subscription_events`, `invoices`, `billing_payments`, `subscription_requests`, `payment_methods`, `billing_attempts`(0007).
- `0014_plans_2026.sql` reescribe planes/precios; `0019_retire_unimplemented_modules.sql` retira `cobranza_avanzada` y límite `branches`.

#### Operación financiera (`0001_core.sql`, `0009_financial_integrity.sql`, `0016–0018`, `0020`)
- `clients` (soft delete `deleted_at`, estado), `client_documents` (R2 key, tamaño, tipo).
- `loans` (estado, moneda, tasa bps, método, frecuencia, `custom_days`, `schedule_version`, totales, mora, gracia, idempotencia), `loan_schedule_versions`, `installments` (por versión y número, `total_cents`, `principal_cents`, `interest_cents`, `fee_cents`, pagos parciales, `late_fee_accrued_cents`, estado), `loan_adjustments`.
- `payments`, `payment_allocations` (montos por componente y cuota), `payment_reversals`.
- `cash_registers` (por usuario, apertura/cierre/arqueo, `expected_balance_cents`, `counted_balance_cents`, `difference_cents`), `cash_movements` (dirección, categoría, moneda, `source_type/source_id`, descripción).
- `collection_assignments`, `collection_activities`.

#### Otros
- `notifications`.

### 2. Restricciones y relaciones (verificado)

- **Foreign keys** declaradas en `0001_core.sql` (p. ej. `client_documents.org_id/client_id`, `loans.org_id/client_id`, `installments.loan_id`, `payments.org_id/loan_id/client_id`, `payment_allocations.payment_id/installment_id`, `cash_movements.register_id`, `audit_logs.org_id/actor_user_id`).
- **CHECK** de dominio en estados: p. ej. `loans.status IN ('draft','active','settled','defaulted','cancelled','restructured')`; `installments.status IN ('pending','partial','paid','overdue','restructured','cancelled')`; `cash_registers` estados/campos; direcciones/ métodos por CHECK.
- **Índices** por `(org_id, …)` en tablas principales y claves de búsqueda (p. ej. `ix_cash_registers_org_arqued (org_id, status, arqued_at)` en `0018`).
- **Idempotencia** en BD: claves de idempotencia de préstamos y pagos (`loan`/`payment` por org) y `provider_ref` único por proveedor en `billing_payments`.
- **Aislamiento multiempresa:** todas las consultas revisadas incluyen `org_id = ?`; los IDs son UUID/prefijados (`cli_`, `lon_`, `pay_`, etc.). Pruebas de aislamiento (`isolation-payments`, `cash-collectors`) validan 404 cruzado.
- **Migraciones aditivas:** `0009` introdujo integridad de pagos; `0016–0018` caja por cobrador y arqueo; `0020` imagen de referencia del pago. `0019` corrige catálogo.

### 3. Triggers, vistas y RLS

- **Triggers/views:** no hay `CREATE TRIGGER` ni `CREATE VIEW` en `migrations/` (búsqueda global).
- **RLS:** SQLite/D1 no soporta Row-Level Security; el aislamiento es por **aplicación** (`org_id` en cada consulta + sesión/organización resuelta en servidor). Depende de disciplina de código; hay pruebas que lo cubren en módulos muestreados.
- **Riesgo DB-001 (P2):** invariantes financieras (suma de cuotas = total del préstamo, pagos por cuota ≤ total, coherencia de estado) no están garantizadas por constraints/triggers de BD; solo por cálculo de la aplicación y por `db.batch` atómico. Cualquier escritura futura fuera de los repositorios o un bug de código podría dejar datos inconsistentes sin detección.
- **Recomendación:** añadir checks/triggers de integridad (p. ej. `paid_principal_cents <= principal_cents`, `amount_cents > 0`), o un job de reconciliación periódico con reportes de anomalías.

### 4. Consistencia y concurrencia

- D1 no tiene transacciones interactivas: se usa `db.batch([...])` (atómico) para pago + allocations + update de cuotas y devoluciones.
- **PAY-001 (P2):** el registro de pago calcula saldo pendiente y luego inserta en batch; dos solicitudes concurrentes del mismo préstamo podrían pasar ambas la validación de saldo antes de que alguna escriba (no hay `UPDATE … WHERE outstanding >= ?` de guardia ni bloqueo optimista por `version`). Mitigaciones existentes: idempotencia por clave (no protege concurrencia con claves distintas) y `MIN()` en los updates de cuotas.
- **Caja:** el cierre/arqueo usa `WHERE … status='closed' AND arqued_at IS NULL` lo que da idempotencia semántica; el arqueo recalibra `expected_balance_cents` si es nulo.
- **Números:** importes siempre enteros; totales y saldos recalculados en SQL (no almacenados obsoletos) en `getPortfolioReport`/`getDashboardTotals`.

### 5. Datos personales y seguridad en BD

- No se almacenan contraseñas en claro: `password_hash`, `password_salt`, `password_iterations` (PBKDF2, `lib/passwords.ts`).
- Sesiones: hash de token (`hashToken`) y cookie HttpOnly.
- **Riesgo:** documentos de cliente y comprobantes residen en R2 privados; las URL son endpoints autenticados con verificación de org (`routes/payments.ts` referencia imágen, `routes/clients.ts` documentos). No hay cifrado a nivel de aplicación en BD (gestionado por Cloudflare); evaluar requisitos regulatorios.
- `audit_logs` con `before/after` JSON e IP/user-agent; `0020` registra `cash.register_arqueo_reverted`, `payment.reference_image_attached`.

### 6. Verificaciones ejecutadas

| Prueba | Resultado |
| --- | --- |
| Batería `tests/worker/*` (D1 en memoria con todas las migraciones) | ✅ 84/84 total (incluye `financial-integrity`, `isolation-payments`, `advance-payment`, `cash-*`, `payment-reference-image`) |
| Revisión de constraints/migraciones | ✅ revisada (este documento) |
| Restauración de backup / DR | ⏳ **No ejecutada** (sin entorno) |
| Prueba de concurrencia real (dos pagos simultáneos) | ⏳ **No ejecutada** (requiere arnés de concurrencia; riesgo documentado) |

### 7. Conclusión

El diseño de datos es **coherente, multitenant y auditable**, con constraints de dominio e idempotencia en las tablas clave. Las debilidades son la ausencia de RLS/triggers (esperable en D1; se compensa con disciplina y pruebas) y la falta de guardia explícita ante concurrencia en pagos. Se recomienda (P2) una capa de reconciliación/constraints adicionales y una prueba de concurrencia antes de escalar.

---

<!-- Fuente original: docs/auditoria/05-AUDITORIA-SEGURIDAD.md -->

## 05 — Auditoría de seguridad y aislamiento SaaS

**Alcance:** autenticación, sesiones, CSRF, autorización, permisos, multitenencia, archivos, webhooks, demo, cabeceras, validación de entrada y manejo de errores. **Método:** revisión estática + pruebas automatizadas existentes. **No se realizaron pruebas de penetración ni ataques activos.**

---

### 1. Autenticación y sesiones

| Control | Evidencia | Valoración |
| --- | --- | --- |
| Hash de contraseña | `lib/passwords.ts`: PBKDF2–SHA-256 vía WebCrypto, sal aleatoria 16 B, 256 bits, iteraciones configurables (10k–100k, defecto 100k) | ✅ Adecuado para Workers (límite de PBKDF2 de la plataforma) |
| Cookie de sesión | `lib/session-cookie.ts`: `HttpOnly`, `SameSite=Lax`, `Secure` si `https:`, `Path=/` | ✅ correcto |
| Token de sesión | Se guarda hash del token en `sessions` (`hashToken`), expiración y revocación (logout, `revoke-others`, borrado por id) | ✅ |
| Intentos de login / rate limit | `services/auth-service.ts` usa `hitRateLimit` (login 10/15 min por IP+email; registro 5/h; verificación/resend con límites) y `login_attempts` | ✅ |
| Códigos de verificación | `email_verifications` con límite `MAX_VERIFICATION_ATTEMPTS = 5`, expiración, reenvío limitado | ✅ (revisión estática + prueba `email-verification`) |
| Recuperación de contraseña | `forgot/reset` con token; no se verificó si el token se guarda hasheado (**pendiente de confirmar**, ver 06) | ⚠️ a verificar |
| 2FA / MFA | No existe | ❌ Brecha funcional P4 / operativa P1 (lanzamiento) |
| Bloqueo por cuenta | `user.status === 'blocked'` rechaza login; sin bloqueo automático de cuenta (solo rate limit) | ⚠️ aceptable con rate limit |

### 2. Protección CSRF

- `middleware/core.ts` → `csrfMiddleware`: en métodos no seguros (excepto `/api/webhooks/*`) valida que `Origin` (o `Referer` si no hay `Origin`) coincida con el host de la petición o con `APP_URL`. Si `Origin` es inválido → 403.
- **Observación:** si la petición no trae `Origin` ni `Referer` (clientes no navegador), no se bloquea; mitigado por `SameSite=Lax` en la cookie. Correcto para una API de navegador; documentar.

### 3. Autorización y permisos

- `middleware/session.ts`: sesión → usuario → organización activa validada contra `organization_members` activa y `organizations.status='active'`; perfil y permisos se derivan de la base (no de headers).
- `middleware/guards.ts`: `requireAuth`, `requireOrg`, `requireVerifiedEmail`, `requirePermission(permission)` (denegación por defecto por endpoint), `requireModule(moduleKey)` (plan), `requirePlatformAdmin` (bloquea demo y no admins), `requireWritableSubscription` (bloquea escrituras si suscripción expirada/cancelada, con exenciones de auth/public/webhooks/admin/subscriptions), `blockDemoWrites` (demo: solo GET/HEAD/OPTIONS y allowlist de auth + `/api/public/demo` + `POST /api/subscriptions/quote`).
- 26 permisos definidos en `shared/rbac.ts`; plantillas owner (todo), admin (todo menos `billing.manage`), supervisor (operación, caja, reportes, sin billing.manage), collector (solo su operación, sin `cash.close`), viewer (solo lecturas).
- `effectivePermissions` impide acciones sin permiso `.read` de su grupo; `togglePermission` mantiene coherencia.
- **Observación:** al ser permisos por plantilla + edición, no hay roles personalizados (P4), pero la asignación está restringida (`ASSIGNABLE_ROLE_KEYS`).
- **Rutas sensibles verificadas:** admin con `requirePlatformAdmin`; arqueo con `cash.close` + exclusión de collector; reversión de pago con `payments.reverse`; ajuste/cancelación de préstamo con permisos específicos; documentos con `clients.documents`; exportaciones con permiso de exportación.

### 4. Multitenencia y aislamiento

- **Sesión-organización:** `sessionMiddleware` + `organizationMiddleware` resuelven `orgId` desde la sesión/membresía; nunca desde un header del cliente. `switch-org` valida membresía.
- **Consultas:** todas las consultas revisadas en repositorios incluyen `org_id = ?`; las rutas anidan `requireOrg`.
- **Archivos:** `/api/files/logo/:orgId` es público por diseño (branding); documentos y comprobantes de pago pasan por rutas autenticadas que verifican pertenencia a la org (404 cruzado).
- **Pruebas:** `isolation-payments.test.ts` (clientes/préstamos/pagos entre orgs → 404), `cash-collectors.test.ts` (caja propia), `payment-reference-image.test.ts` (imagen cruzada → 404), `demo-mode.test.ts`.
- **Riesgo residual:** no RLS en D1; una consulta nueva sin `org_id` rompería el aislamiento. Mitigación: code review + tests por módulo. (P2, ver DB-001.)

### 5. Demo pública de solo lectura

- Servidor fuerza solo lectura (`blockDemoWrites`): GET/HEAD/OPTIONS permitidos, auth permitido, y `POST /api/subscriptions/quote` como cálculo puro.
- La demo pública no accede a `/api/admin` (`requirePlatformAdmin` la bloquea con 404).
- **Verificado por prueba** `demo-mode.test.ts`.

### 6. Cabeceras y transporte

- `secureHeaders` en `/api/*`: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Cross-Origin-Resource-Policy`, `Cross-Origin-Opener-Policy`, HSTS, Permissions-Policy. Respuestas API con `Cache-Control: no-store`.
- **CSP del frontend:** `public/_headers` (Pages) incluye `cdn.jsdelivr.net`; el despliegue en `workers.dev` observado en auditoría previa respondía una CSP sin ese dominio — **DEP-001 (P0)**. Además la CSP permite `style-src 'unsafe-inline'` por estilos en línea (SEC-001, P2).
- Límite de tamaño de cuerpo JSON: 1 MB (`app.ts`) para métodos de escritura; subidas por multipart (documentos ≤ 10 MB, comprobante ≤ 512 KB, logo ≤ 512 KB) gestionadas por ruta.

### 7. Archivos y validación de contenido

- Validación de tipo por extensión/MIME + **firma mágica** (`lib/file-type.ts`: JPEG, PNG, WEBP, PDF, DOC/DOCX) y límites de tamaño; los archivos se guardan en R2 con claves por org/prefijo y se sirven solo por rutas autenticadas (documentos) o públicas de logo.
- Imagen de comprobante de pago: validada en servidor (tipo, firma mágica, ≤ 512 KB, pago confirmado, cuota de almacenamiento), servida con `Content-Disposition: inline` y `Cache-Control: private, no-store`-like.
- **Observación:** el contenido de documentos no se analiza por malware/virus (P4/P2 según riesgo).

### 8. Webhooks y facturación

- `routes/webhooks.ts`: verifica HMAC-SHA256 con `BILLING_WEBHOOK_SECRET` usando `crypto.subtle.verify`, valida campos, idempotencia por `providerRef`, verifica monto contra factura. Si falta el secreto devuelve 503.
- No hay endpoint de pruebas del webhook ni prueba automatizada existente (ver 06).

### 9. Validación de entrada y errores

- Esquemas Zod centralizados (`shared/validation.ts`) para cuerpos y queries; `parseBody` devuelve 400 con detalle; `parseQuery` para listados; `errorHandler` no expone stack en respuestas 5xx (solo código y mensaje), logs del servidor con requestId.
- Validaciones de negocio adicionales en servicios (cliente bloqueado, saldo, caja abierta, estados, permisos).
- **Observación:** los mensajes de error de negocio son específicos y pueden revelar existencia de recursos si no se controla el orden de comprobaciones; en pruebas de aislamiento se devuelve 404.

### 10. Observabilidad y auditoría

- `audit_logs` con actor, acción, entidad, before/after, IP, user-agent; auditoría en login/registro, cambios de plan, préstamos, pagos, reversión, arqueo y reversión de arqueo, caja, miembros/permisos.
- `observability` habilitada en `wrangler.jsonc` (100% head sampling) y `console.error` para 5xx con requestId.
- **No hay** monitoreo de seguridad/alertas ni retención definida de logs (operativo).

### 11. Resultado de seguridad

| Área | Valoración |
| --- | --- |
| Control de acceso y aislamiento | 🟢 Fuerte (denegación por defecto por permisos + org, pruebas) |
| Contraseñas y sesiones | 🟢 PBKDF2 + cookies seguras + revocación |
| CSRF / demo / plan gating | 🟢 Implementado en servidor, con pruebas |
| Cabeceras / CSP | 🟡 DEP-001 (P0) + `unsafe-inline` (P2) |
| Robustez ante concurrencia | 🟡 PAY-001 (P2) |
| MFA / pentest / backups | 🔴 Pendientes de lanzamiento (P1, OPS-001) |

**No se encontraron vulnerabilidades críticas de acceso entre organizaciones en el código revisado.** El riesgo P0 de seguridad/operación está en el drift de despliegue (DEP-001) y en la ausencia de MFA/pentest/backups probados para clientes reales.

---

<!-- Fuente original: docs/auditoria/06-CASOS-DE-PRUEBA.md -->

## 06 — Casos de prueba (ejecutados, fallidos y pendientes)

**Fecha:** 2026-12-18. **Entorno de ejecución:** Vitest con `@cloudflare/vitest-plugin` (D1/R2/Queues simulados en memoria, cada archivo aislado), más script temporal fuera del repositorio para verificación matemática independiente. **No se usaron datos productivos ni se modificó el proyecto.**

---

### 1. Batería automatizada existente — ejecutada ✅

Comando: `npm test` (en `C:\Users\Admin\Documents\Proyectos\Credibas`) → **18 archivos, 84 pruebas aprobadas, 0 fallidas** (duración ~21 s).
También `npm run typecheck` (0 errores) y `npm run lint` (0 errores).

| Archivo | Cobertura principal |
| --- | --- |
| `tests/unit/finance.test.ts` | Fechas (fin de mes, bisiesto implícito), dinero (separadores, reparto centavos, bps), interés plano, cuota fija, capital constante, rechazo de tasa inválida y cuota que no cubre intereses, mora con gracia, asignación por orden por defecto y configurable, sobrepago con remanente, cuotas ya pagadas, abono a capital |
| `tests/unit/pricing.test.ts` | Cotizador/planes (precio por usuario, módulos, ciclo) |
| `tests/unit/format.test.ts` | Formateo de dinero/fechas/montos |
| `tests/unit/file-type.test.ts` | Detección de firmas mágicas |
| `tests/worker/advance-payment.test.ts` | Pago/abono anticipado |
| `tests/worker/billing-cycle.test.ts` | Ciclo de facturación/renovación |
| `tests/worker/cash-arqueo-revert.test.ts` | Arqueo y reversión de arqueo, permisos y aislamiento (nueva en iteración previa) |
| `tests/worker/cash-collectors.test.ts` | Cajas por cobrador, cierre/arqueo, permisos |
| `tests/worker/catalog.test.ts` | Catálogo de planes/módulos/addons |
| `tests/worker/custom-plan.test.ts` | Plan personalizado |
| `tests/worker/demo-mode.test.ts` | Demo de solo lectura y allowlist de cotización |
| `tests/worker/email-verification.test.ts` | Registro/verificación por código |
| `tests/worker/financial-integrity.test.ts` | Integridad de saldos, distribución y totales |
| `tests/worker/isolation-payments.test.ts` | Aislamiento entre organizaciones y pagos/reversión |
| `tests/worker/members.test.ts` | Miembros, roles, invitaciones |
| `tests/worker/payment-reference-image.test.ts` | Comprobante: subida, lectura, tipo/firma, aislamiento, pago revertido (nueva) |
| `tests/worker/plan-enforcement.test.ts` | Límites por plan y módulos |
| `tests/worker/xlsx.test.ts` | Exportación XLSX |

### 2. Verificación matemática independiente — ejecutada ✅

Script temporal `%TEMP%\credibas-audit\scenario.ts` (bundle con esbuild del paquete `src/shared/finance`, ejecutado con Node v24). No deja archivos en el repositorio.
Casos y resultados detallados en [03-AUDITORIA-FINANCIERA.md](./03-AUDITORIA-FINANCIERA.md) §3 (13 escenarios, todos coincidentes con el cálculo independiente).

### 3. Pruebas de UI / navegador

- No hay pruebas E2E automatizadas en el repositorio (`tests/` solo unit/worker).
- En jornadas previas se verificaron manualmente flujos de UI con un navegador integrado (pagos, cobros, caja, modal de detalle de caja, arqueo/reversión). **En esta fase de auditoría no se ejecutaron pruebas E2E nuevas**; se recomienda formalizarlas (P2 QA-001).

### 4. Casos probados por revisión estática (no ejecutados)

- Validación de entradas Zod en todos los endpoints con cuerpo/query (revisión de `validation.ts` y `routes/*`).
- CSRF y cabeceras: middleware revisado (`app.ts`, `middleware/core.ts`).
- Webhook HMAC: revisado código; **sin prueba automática**.
- Permisos por rol: revisión de cada `requirePermission` en rutas y de `rbac.ts`.
- Aislamiento multitenant: revisión de `org_id` en repositorios y pruebas cruzadas existentes.

### 5. Casos de prueba que NO pudieron ejecutarse (pendientes, con motivo)

| Caso | Motivo | Qué falta para ejecutarlo |
| --- | --- | --- |
| Cobro real de suscripción (LAFISE u otro) | `payments/lafise.ts` es stub; no hay credenciales ni sandbox | Implementar adaptador y credenciales; probar `charge`, `getCharge`, webhook |
| Webhook de facturación de extremo a extremo | Requiere secreto `BILLING_WEBHOOK_SECRET` y proveedor | Test de integración con firma HMAC y payload realista |
| Pago de suscripción manual + factura aprobada por admin | Funciona en código; no se ejecutó UI/API en esta fase | Prueba de worker con admin y org |
| Restauración de backup / recuperación (DR) | Sin entorno de respaldo | Procedimiento documentado + simulacro |
| Concurrencia de pagos simultáneos | No hay arnés de concurrencia | Test con dos requests paralelas y saldo límite |
| Envío real de correo (relay/verificación/invitación) | Proveedor externo; entorno de prueba usa consola | Prueba con proveedor real o sandbox |
| 2FA / MFA | No implementado | Funcionalidad + pruebas |
| Exportación/portabilidad de datos por organización | No existe endpoint de “descargar todos mis datos” | Funcionalidad + pruebas |
| Envío/validación de `turnstile` con clave real | Requiere site key/secret de Cloudflare Turnstile | Prueba con claves de prueba |
| Navegación E2E de todas las pantallas | Sin Playwright/Cypress en repo | Añadir suite E2E (p. ej. Playwright) |

### 6. Resumen cuantitativo

- Pruebas automatizadas ejecutadas: **84** (todas aprobadas).
- Escenarios matemáticos independientes ejecutados: **13** (todos aprobados).
- Comandos de calidad ejecutados: `typecheck` ✅, `lint` ✅, `test` ✅.
- Pruebas de seguridad activas/pentest: **0 ejecutadas** (fuera de alcance de esta fase; pendiente OPS-001).
- Pruebas de UI manuales: ninguna nueva en esta fase (evidencia previa de la iteración).

---

<!-- Fuente original: docs/auditoria/07-ERRORES-ENCONTRADOS.md -->

## 07 — Errores encontrados (defectos y riesgos verificados)

**Convención de prioridades:** P0 crítico · P1 alto · P2 medio · P3 bajo · P4 mejora/brecha funcional (las funcionalidades inexistentes selistan en [08-FUNCIONALIDADES-FALTANTES.md](./08-FUNCIONALIDADES-FALTANTES.md)).
**Evidencia:** “Estática” = revisión de código/esquema en esta fase; “Previa” = evidencia en vivo registrada en la auditoría previa del 2026-12-18 (no re-ejecutada); “Prueba” = test automatizado.

---

### 1. Cuadro resumen

| Código | Prio | Módulo | Problema | Evidencia | Estado |
| --- | :---: | --- | --- | --- | --- |
| DEP-001 | 🔴 P0 | Infraestructura/despliegue | Dos orígenes productivos desincronizados; CSP de `workers.dev` sin `cdn.jsdelivr.net`; `APP_URL`, canonical y OG en hosts distintos | Previa (cabeceras en vivo; `wrangler.jsonc` `APP_URL`; `public/_headers`; `index.html`) | Abierto |
| BILL-001 | 🔴 P0 | Suscripciones | Cobro recurrente no automatizado: adaptador LAFISE es un stub; `PAYMENTS_PROVIDER: "manual"` | Estática (`services/payments/lafise.ts`, `wrangler.jsonc`) | Abierto |
| DOC-001 | 🟠 P1 | Documentación | Docs comerciales/README desactualizados frente a planes vigentes | Previa (`docs/SUBSCRIPTIONS.md`, `PRICING-RESEARCH.md`, `README.md`) | Abierto |
| CI-001 | 🟠 P1 | Calidad/CI | CI no cubre la rama operativa `preview` | Previa (`.github/workflows/ci.yml`) | Abierto |
| OPS-001 | 🟠 P1 | Operación/seguridad | Sin 2FA, sin pentest, backups sin prueba de restauración, legal/DPA pendientes | Previa (`PRODUCTION_READINESS.md`, `docs/SECURITY.md`) | Abierto |
| ENV-001 | 🟠 P1 | Entorno | Staging aislado no confirmado (ambos hosts responden `production`) | Previa (`docs/DEPLOYMENT.md`) | Abierto |
| FIN-001 | 🟠 P1 | Financiero | Mora se recalcula sobre saldo actual y sobre la cuota total (no solo capital); política no definida | Estática (`payment-service.ts` `accrueLateFees`; `late-fees.ts`) + Prueba unit | Abierto — requiere decisión de negocio |
| PAY-001 | 🟡 P2 | Pagos/DB | Sin guardia de concurrencia en registro de pagos simultáneos (posible sobre-aplicación) | Estática (`payment-service.ts` + `repositories/payments.ts`) | Abierto |
| FIN-002 | 🟡 P2 | Financiero | Tasa “anualizada” es nominal (`periódica × periodos/año`), no efectiva | Estática (`schedule.ts` `generateSchedule`) | Abierto — decisión de negocio |
| DB-001 | 🟡 P2 | Base de datos | Sin triggers/constraints de invariantes financieras; D1 sin RLS; integridad depende de código | Estática (`migrations/*.sql` sin TRIGGER/VIEW) | Abierto |
| SEC-001 | 🟡 P2 | Seguridad frontend | CSP permite `style-src 'unsafe-inline'`; estilos en línea | Previa/Estática (`public/_headers`, `PricingPage.tsx`) | Abierto |
| QA-001 | 🟡 P2 | QA | Sin E2E automatizado; sin pruebas de webhook/facturación manual/recuperación de contraseña | Estática (`tests/`) | Abierto |
| MAIN-001 | 🟡 P2 | Mantenibilidad | Archivos muy grandes acoplados (`SettingsPage.tsx`, `pages.css`, `components.css`) | Estática | Abierto |
| UI-001 | ⚪ P3 | Contenido comercial | Copy interna/contradictoria en Precios (“hipótesis sujetas a revisión”, FAQ cambio inmediato) | Previa (`PricingPage.tsx`) | Abierto |
| DEMO-001 | ⚪ P3 | Demo | Naming usuario/empresa inconsistente y plan demo “Expirada” | Previa | Abierto |
| TMP-001 | ⚪ P3 | Limpieza repo | Archivo temporal sin seguimiento (`public/og/inicio(old).png`) | Previa (`git status`) | Abierto |

> **Resueltos en iteraciones previas (verificados por test/código):** MOD-001 (retiro de módulos `cobranza_avanzada` y límite `branches`, migración `0019`), PRICING-001 (SEO “15 días” → “14 días” en `seo-routes.mjs`), DEMO-002 (demo de solo lectura con allowlist de cotización en `guards.ts` + `demo-mode.test.ts`), SB-001 (copy de planes). No se reabren.

---

### 2. Detalle de hallazgos

#### DEP-001 — Dos orígenes productivos desincronizados (P0)
- **Módulo:** Infraestructura / despliegue.
- **Evidencia (previa, 2026-12-18):** `workers.dev` respondía `Content-Security-Policy` sin `https://cdn.jsdelivr.net`; `pages.dev` sí lo incluía; `public/_headers` actual lo incluye; `wrangler.jsonc` fija `APP_URL: https://credibas.osais1000.workers.dev` mientras `index.html`/canonical apuntan a `pages.dev`; el Panel carga Chart.js desde `cdn.jsdelivr.net` (`src/client/lib/chartjs.ts`).
- **Impacto:** gráficas del Panel bloqueadas por CSP en uno de los hosts; SEO duplicado (dos hosts con contenido equivalente); confusión de entorno productivo.
- **Riesgo financiero:** informes/panel no operativos en el host afectado.
- **Riesgo seguridad:** políticas divergentes entre despliegues; difícil razonar sobre superficie expuesta.
- **Reproducción:** comparar cabeceras `Content-Security-Policy` de ambos hosts y abrir el Panel en `workers.dev`; inspeccionar `APP_URL` y canonical.
- **Esperado:** un único origen canónico con build y CSP alineados; el otro con 301.
- **Obtenido:** dos builds distintos sirviendo la misma app.
- **Solución recomendada:** elegir dominio canónico; redesplegar Worker desde HEAD; unificar `APP_URL`, canonical, OG y sitemap; 301 del host secundario; añadir verificación de cabeceras en CI.
- **Dependencias:** ninguna. **Riesgo de corregir:** bajo.

#### BILL-001 — Cobro de suscripciones no automatizado (P0)
- **Módulo:** Suscripciones / facturación.
- **Evidencia:** `src/worker/services/payments/lafise.ts` lanza `PaymentProviderUnavailable`; `wrangler.jsonc` → `PAYMENTS_PROVIDER: "manual"`; `docs/SUBSCRIPTIONS.md` describe flujo manual con aprobación administrativa (ruta admin `POST /api/admin/billing-payments/:id/confirm`).
- **Impacto:** renovaciones dependen de confirmación manual; no hay cobro recurrente real al vencer; el “motor” `billing-cycle.ts` existe y está probado (`billing-cycle.test.ts`) pero sin proveedor que cobre.
- **Riesgo financiero:** ingresos no recurrentes / mora de suscripción; clientes activos con plan vencido si nadie confirma.
- **Riesgo seguridad:** ninguno directo.
- **Reproducción:** configurar la app en producción; el ciclo de facturación no puede cobrar; `lafise` devuelve error de proveedor no disponible.
- **Esperado:** cobro/renovación automática (o política operativa formal con SLA).
- **Obtenido:** confirmación manual.
- **Solución recomendada:** implementar adaptador `PaymentProvider` (charge/getCharge/webhook) con proveedor que opere en Nicaragua; mantener manual como respaldo; definir proceso operativo de renovación mientras tanto.
- **Dependencias:** contrato con proveedor. **Riesgo de corregir:** medio (dinero).

#### DOC-001 — Documentación comercial desactualizada (P1)
- **Evidencia previa:** `docs/SUBSCRIPTIONS.md` y `docs/PRICING-RESEARCH.md` con precios previos; `README.md` cita migraciones 0001–0002.
- **Impacto:** due diligence y promesas comerciales erróneas. **Solución:** actualizar docs y añadir verificación de precios contra `shared/plans`/migraciones. **Dependencias:** ninguna.

#### CI-001 — CI no cubre `preview` (P1)
- **Evidencia previa:** `.github/workflows/ci.yml` dispara en `main`/`develop`/PR; la rama desplegada en Pages es `preview`.
- **Impacto:** cambios llegan a producción sin lint/typecheck/test. **Solución:** incluir `preview` en `push`/`pull_request`. **Dependencias:** ninguna.

#### OPS-001 — Pendientes de lanzamiento (P1)
- **Evidencia previa:** `PRODUCTION_READINESS.md` §11/§14; `docs/SECURITY.md`: sin 2FA, sin pentest, sin backups probados, legal/DPA pendientes.
- **Impacto:** riesgo operativo/regulatorio para clientes reales. **Solución:** plan de lanzamiento (MFA, pentest, prueba de restauración, DPA/términos revisados por abogado). **Dependencias:** decisión de negocio.

#### ENV-001 — Staging aislado no confirmado (P1)
- **Evidencia previa:** `docs/DEPLOYMENT.md` §8.1; ambos hosts reportan `production`.
- **Impacto:** riesgo de pruebas sobre datos productivos. **Solución:** segundo entorno con D1/R2/Queues propios y `APP_ENV=staging`. **Dependencias:** configuración Cloudflare.

#### FIN-001 — Política de mora ambigua (P1)
- **Módulo:** Pagos/Mora.
- **Evidencia estática:** `payment-service.ts` → `accrueLateFees()` usa `paid = paid_principal + paid_interest + paid_fee` y `totalCents = installment.total_cents` (capital+interés+comisión) y **asigna** `late_fee_accrued_cents = calculateLateFeeCents(...)` (recálculo). `late-fees.ts` calcula `saldo × tasa_diaria × (días − gracia)`.
- **Impacto:** mora sobre interés/comisión (no solo capital); pagos parciales pueden disminuir mora ya devengada porque se recalcula con el nuevo saldo.
- **Riesgo financiero:** ingresos por mora diferentes a la política comercial/legal; posible reclamo del cliente.
- **Riesgo seguridad:** n/a.
- **Reproducción (conceptual):** cuota 100,000 con 2 días de gracia; a los 10 días se cobra 2,000 de mora; se paga 40,000 a los 10 días + 1 día: la mora se recalcula sobre 60,000 (no conserva 2,000+).
- **Esperado:** definir y documentar: base (¿capital o cuota?), fórmula (¿simple/acumulativa?), tratamiento de pagos parciales y de mora ya pagada.
- **Obtenido:** cálculo simple no capitalizable recalculado; consistente con la doc técnica pero sin validación de negocio.
- **Solución recomendada:** decisión documentada por negocio; si debe ser acumulativa, registrar cargos por día/tramo o congelar al pago; parametrizar base (capital vs cuota).
- **Dependencias:** definición de negocio. **Riesgo de corregir:** alto si cambia cálculo para atrás (migración de saldos).
- **Pruebas:** unit `finance.test.ts` (mora con gracia) y escenario independiente (mora = 2,400) confirman la fórmula actual.

#### PAY-001 — Concurrencia de pagos (P2)
- **Evidencia:** `payment-service.ts` lee préstamo + cuotas, calcula distribución y luego `createPaymentWithAllocations` ejecuta `db.batch` (insert pago, allocations, update cuotas con `MIN`, settle loan). No hay `UPDATE … WHERE saldo >= monto` ni `version`.
- **Impacto:** dos pagos simultáneos podrían sobre-aplicar capital/saldo.
- **Reproducción:** dos `POST /api/payments` concurrentes por el saldo total restante con `idempotencyKey` distintos.
- **Esperado:** rechazo del segundo (o serialización).
- **Solución:** guardia optimista en la cuota (`UPDATE installments SET … WHERE paid_principal + ? <= principal` y verificar `changes`), o contador de versión del préstamo; prueba de concurrencia.
- **Dependencias:** DB-001. **Riesgo:** medio.

#### FIN-002 — Anualización nominal (P2)
- **Evidencia:** `schedule.ts` `annualizedRateBps = round(r × periodsPerYear × 10000)`; se usa en el resultado del calendario y simulador.
- **Impacto:** en flat la tasa efectiva anual difiere de la mostrada. **Esperado:** etiquetar “nominal anual” y/o mostrar TEA/IRR. **Solución:** copy + cálculo TEA opcional (flujo de caja con `Decimal.js`). **Dependencias:** definición comercial/legal.

#### DB-001 — Integridad sin triggers/RLS (P2)
- **Evidencia:** búsqueda `CREATE TRIGGER|CREATE VIEW` en `migrations/*.sql` sin resultados; constraints CHECK/FK existen para enums/relaciones, no para invariantes de sumas/estados.
- **Impacto:** un bug o escritura externa puede violar `paid ≤ total`, etc.; el aislamiento depende de `org_id` en cada consulta.
- **Solución:** constraints/triggers selectivos (over D1) o job de reconciliación; mantener tests de aislamiento obligatorios.
- **Dependencias:** ninguna. **Riesgo:** bajo.

#### SEC-001 — CSP con `style-src 'unsafe-inline'` (P2)
- **Evidencia previa/estática:** `public/_headers`; estilos inline en componentes (p. ej. `PricingPage.tsx`).
- **Impacto:** reduce defensa XSS. **Solución:** nonce/hash o mover estilos a clases; endurecer CSP.
- **Dependencias:** sin dependencias. **Riesgo:** bajo.

#### QA-001 — Cobertura automatizada y E2E (P2)
- **Evidencia:** `tests/` solo unit/worker (18 archivos, 84 pruebas); sin Playwright/Cypress. Sin test de `webhooks.ts`, recuperación de contraseña, confirmación manual de pagos de suscripción.
- **Impacto:** regresiones de UI y de integraciones. **Solución:** añadir E2E crítico (login, préstamo, pago, caja/arqueo, suscripción) y tests de webhook/auth. **Dependencias:** CI-001.

#### MAIN-001 — Archivos grandes (P2)
- **Evidencia:** `SettingsPage.tsx` ~1,400 líneas; `pages.css` ~3,000+; `components.css` ~2,200.
- **Impacto:** mantenibilidad y revisión. **Solución:** extraer subcomponentes/hojas. **Dependencias:** ninguna.

#### UI-001, DEMO-001, TMP-001 (P3)
- Copy contradictoria en precios; naming demo; archivo temporal. Sin impacto financiero; saneamiento de producto/repositorio.

---

### 3. Clasificación financiera/seguridad de cada hallazgo abierto

| Código | Impacto empresarial | Riesgo financiero | Riesgo de seguridad |
| --- | --- | --- | --- |
| DEP-001 | Panel/SEO rotos en host afectado | Medio (operación/informes) | Medio (superficie divergente) |
| BILL-001 | Renovación manual, baja escalabilidad | Alto (ingresos) | Bajo |
| DOC/CI/OPS/ENV | Riesgo de entrega y cumplimiento | Medio | Medio/Alto (lanzamiento) |
| FIN-001 | Reclamos por mora; ingresos distintos | Alto | Bajo |
| PAY-001 | Sobre-aplicación bajo concurrencia | Alto (caso borde) | Bajo |
| FIN-002 | Interpretación de tasas | Medio | Bajo |
| DB-001 | Deriva de datos | Medio | Medio |
| SEC-001 | XSS mitigado parcialmente | Bajo | Medio |
| QA/MAIN | Regresiones y deuda | Medio/Bajo | Bajo |

---

<!-- Fuente original: docs/auditoria/08-FUNCIONALIDADES-FALTANTES.md -->

## 08 — Funcionalidades empresariales faltantes (P4)

**Criterio:** el producto no las tiene o las tiene incompletas frente a lo que una empresa financiera real necesita. Se basan en la revisión de módulos y en la comparación general con sistemas de referencia (Apache Fineract / Mifos: originación, productos, calendarios flexibles, mora configurable, contabilidad, reportes regulatorios). No se copian reglas de esas plataformas, solo capacidades.

---

### 1. Originación y evaluación de crédito
| # | Capacidad | Estado actual | Por qué importa |
| --- | --- | --- | --- |
| 1 | Solicitud de crédito (registro, documentos, estados) | No existe (el préstamo se crea directo `active`) | Sin trazabilidad de solicitudes, buró, capacidad de pago ni aprobaciones |
| 2 | Evaluación de capacidad de pago / endeudamiento / scoring | No existe | Decisiones de crédito quedan fuera del sistema |
| 3 | Flujo de aprobación multinivel | No existe | Control interno y segregación de funciones |
| 4 | Historial de solicitudes y rechazos | No existe | Auditoría comercial y cumplimiento |

### 2. Productos crediticios y modalidades
| # | Capacidad | Estado | Por qué importa |
| --- | --- | --- | --- |
| 5 | Catálogo de productos (tasas, plazos, requisitos, montos min/max, comisiones) | No existe (parámetros libres por préstamo) | Estandariza la oferta y controla riesgo |
| 6 | Frecuencias: dos veces al mes, bimestral, trimestral, semestral, anual | No (hay diario, semanal, quincenal 14 días, mensual, personalizada en días) | Cubre productos comunes |
| 7 | Pago único al vencimiento (bullet/balloon) | No (personalizada aproxima, sin “capital al final”) | Créditos de capital de trabajo |
| 8 | Período de gracia de capital (no solo mora) | No (`grace_days` solo afecta cálculo de mora) | Créditos de gracia/agro |
| 9 | Interés compuesto / tasa variable / tasas por tramos | No | Portafolio avanzado |
| 10 | Pago de solo intereses con capital al vencimiento | No | Modalidad común |
| 11 | Refinanciamiento que cancela el préstamo anterior y consolida | Parcial (reestructuración dentro del mismo préstamo con nueva versión) | Procesos de refinanciación reales |

### 3. Mora, condonación y cobranza
| # | Capacidad | Estado | Por qué importa |
| --- | --- | --- | --- |
| 12 | Condonación de mora/interés con autorización | No existe endpoint | Negociación y recuperación |
| 13 | Base de mora configurable (capital vs cuota) | No (fija cuota total) | Depende de política legal/comercial |
| 14 | Mora acumulativa o congelada por pago | No (recalculo) | Coherencia con contratos |
| 15 | Rutas/GPS/visitas geolocalizadas, WhatsApp/recordatorios al cliente | No (solo notificaciones internas por jobs) | Productividad de cobranza |
| 16 | Promesas de pago con seguimiento automático y alertas | Parcial (registro de promesa; sin seguimiento ni mora por incumplir promesa) | Gestión de cobranza |

### 4. Caja y tesorería
| # | Capacidad | Estado | Por qué importa |
| --- | --- | --- | --- |
| 17 | Transferencias bancarias / conciliación bancaria | No | Manejo real de efectivo/banco |
| 18 | Múltiples cajas por sucursal | No (una caja por cobrador; sin sucursales) | Operación multi-sucursal (sucursal fue retirada correctamente al no existir) |
| 19 | Cierre masivo / entrega de efectivo entre cobradores | No | Operación diaria |

### 5. Contabilidad y reportes
| # | Capacidad | Estado | Por qué importa |
| --- | --- | --- | --- |
| 20 | Contabilidad formal (asientos, mayor, balance, resultados) | No (reportes de gestión) | Requisito regulatorio/fiscal |
| 21 | Reportes regulatorios (cartera por calificación, mora por rango, origen de fondos) | Parcial (aging, cartera, pagos, flujo) | Superintendencias/bancos |
| 22 | Exportación/portabilidad total de datos de la organización | No (exportes parciales XLSX) | Derecho de datos y salida |
| 23 | Cierre contable/mensual con bloqueo de periodos | No | Control de ejercicios |

### 6. Seguridad, identidad y administración
| # | Capacidad | Estado | Por qué importa |
| --- | --- | --- | --- |
| 24 | 2FA/MFA | No | Protección de accesos privilegiados |
| 25 | Roles personalizados | No (plantillas + edición de permisos) | Organizaciones con puestos propios |
| 26 | Registro de accesos/sesiones y alertas de seguridad | Parcial (sesiones y audit_logs) | Detección de incidentes |
| 27 | Firma electrónica / contratos digitales | No | Formalización de créditos |
| 28 | Portal del cliente (consulta de saldo/pagos) | No | Autoservicio y transparencia |

### 7. Plataforma / SaaS
| # | Capacidad | Estado | Por qué importa |
| --- | --- | --- | --- |
| 29 | Cobro automático de suscripciones (pasarela/débito) | No (LAFISE stub, modo manual) | Escalar sin intervención manual |
| 30 | Facturación fiscal / NIF / numeración legal | No (facturas internas y pagos) | Cumplimiento tributario |
| 31 | Backups verificados/DR con RPO/RTO definidos | No documentado/probado | Continuidad |
| 32 | Aislamiento de staging | No confirmado | Seguridad del cambio |
| 33 | Notificaciones al cliente por email/SMS/WhatsApp | Parcial (correos transaccionales de cuenta; recordatorios solo internos) | Cobranza y servicio |

### 8. Priorización sugerida (P4 → alto valor)
1. Solicitud/evaluación/aprobación de crédito (1–4) y catálogo de productos (5).
2. Condonación/parametrización de mora (12–14) una vez definida la política FIN-001.
3. Refinanciamiento formal (11), modalidades balloon/gracias/otras frecuencias (6–10).
4. Contabilidad formal/cierre de periodos y reportes regulatorios (20–23).
5. 2FA, roles personalizados, portal del cliente, portabilidad (24–28, 22).

Cada capacidad faltante es **mejora de producto**, no bug; no se clasifican como P0–P3 para no confundir con defectos, salvo que el negocio las exija para operar (entonces pasan a requisito de lanzamiento).

---

<!-- Fuente original: docs/auditoria/09-PLAN-DE-CORRECCION.md -->

## 09 — Plan de corrección (jerárquico, por dependencias)

**Criterio de orden:** gravedad → impacto financiero → riesgo de seguridad → dependencia técnica → importancia operativa. Cada fila puede cerrarse y volver a correr su prueba de regresión. Los códigos refieren a [07-ERRORES-ENCONTRADOS.md](./07-ERRORES-ENCONTRADOS.md) (bugs/riesgos) y [08-FUNCIONALIDADES-FALTANTES.md](./08-FUNCIONALIDADES-FALTANTES.md) (brechas P4).

---

### 1. Orden de trabajo

| Orden | ID | Prioridad | Módulo | Problema | Depende de | Prueba de regresión |
| :---: | --- | :---: | --- | --- | --- | --- |
| 1 | DEP-001 | P0 | Infraestructura | Elegir origen canónico, redesplegar Worker desde HEAD, unificar `APP_URL`/canonical, 301 y CSP con `cdn.jsdelivr.net` | — | Verificar CSP/`APP_URL` en ambos hosts y Panel con gráficas; CI que compruebe cabeceras |
| 2 | BILL-001 | P0 | Suscripciones | Implementar adaptador `PaymentProvider` real + webhook; mantener manual como respaldo; documentar proceso de renovación provisional | Proveedor/credenciales | `billing-cycle` + integración de proveedor sandbox + webhook firmado |
| 3 | DOC-001 | P1 | Documentación | Actualizar `SUBSCRIPTIONS.md`, `PRICING-RESEARCH.md`, `README.md` a precios/estructura actuales | — | Revisión contra `shared/plans`/migraciones |
| 4 | CI-001 | P1 | CI | Añadir `preview` a triggers de CI (lint/typecheck/test) | — | Ejecución del workflow en PR a `preview` |
| 5 | ENV-001 | P1 | Entornos | Crear staging aislado (D1/R2/Queues propios, `APP_ENV=staging`) | DEP-001 (convención de dominios) | Prueba de despliegue y datos separados |
| 6 | OPS-001 | P1 | Seguridad/operación | 2FA para roles privilegiados, pentest externo, simulacro de restauración de D1/R2, DPA/términos revisados | BILL-001/ENV-001 para alcance | Informe de pentest; acta de restauración; checklist legal |
| 7 | FIN-001 | P1 | Financiero | Definir política de mora (base capital/cuota, simple/acumulativa, pagos parciales) y parametrizarla; documentar contrato | Decisión de negocio | Tests unitarios con la política elegida + escenario de pagos parciales |
| 8 | PAY-001 | P2 | Pagos/DB | Guardia de concurrencia (control optimista/`UPDATE … WHERE`) y prueba de pagos simultáneos | DB-001 | Test de concurrencia + `financial-integrity` |
| 9 | FIN-002 | P2 | Financiero | Decidir comunicación de tasa: nominal anual vs TEA/IRR; mostrar ambos o renombrar | Decisión de negocio | Verificación en simulador y contrato |
| 10 | DB-001 | P2 | Base de datos | Añadir constraints/triggers o job de reconciliación; mantener tests de aislamiento | — | Suite D1 + job de anomalías sin resultados |
| 11 | SEC-001 | P2 | Frontend/seguridad | Endurecer CSP: eliminar `style-src 'unsafe-inline'` (clases/nonce) | — | Cabeceras + navegación con estilos |
| 12 | QA-001 | P2 | QA | Añadir E2E (login→préstamo→pago→caja/arqueo→suscripción) y tests de webhook/recuperación/confirmación manual | CI-001 | Suite E2E en CI |
| 13 | MAIN-001 | P2 | Mantenibilidad | Dividir `SettingsPage.tsx`, `pages.css`, `components.css` | — | typecheck/lint/tests + revisión UI |
| 14 | UI-001 | P3 | Comercial | Corregir copy de precios y FAQ | — | Revisión de contenido |
| 15 | DEMO-001 | P3 | Demo | Unificar nombre de usuario/negocio demo y estado del plan | — | Navegación demo |
| 16 | TMP-001 | P3 | Repo | Eliminar/mover archivo temporal no rastreado | — | `git status` limpio |
| 17 | FUNC-001…033 | P4 | Producto | Brechas funcionales (originación, modalidades, contabilidad, 2FA, portal, portabilidad, etc.) | Priorización de negocio | Plan de producto por fases (ver 08 §8) |

### 2. Secuencia recomendada en olas

- **Ola 0 (antes de cualquier cliente real):** DEP-001, BILL-001, CI-001, ENV-001, DOC-001, OPS-001 (2FA/pentest/backups/legal). Bloqueantes comerciales/operativos.
- **Ola 1 (estabilidad financiera):** FIN-001 (definición de negocio), PAY-001, DB-001, FIN-002 + pruebas de regresión financiera.
- **Ola 2 (calidad y endurecimiento):** SEC-001, QA-001, MAIN-001.
- **Ola 3 (producto):** brechas P4 priorizadas en 08 §8 (originación y catálogo de productos primero).

### 3. Reglas de ejecución segura
- No corregir FIN-001/PAY-001 sin plan de migración de datos históricos; los cambios de fórmula afectan saldos y mora ya registrados.
- Cada corrección debe incluir su test de regresión y ejecutar `npm run typecheck && npm run lint && npm test` (y E2E cuando exista).
- No exponer ni rotar secretos en repositorio; `BILLING_WEBHOOK_SECRET`, claves de proveedor y Turnstile van en secretos de entorno.
- Mantener las pruebas de aislamiento (`isolation-payments`, `cash-*`, `payment-reference-image`) como obligatorias.

---

<!-- Fuente original: docs/auditoria/10-INFORME-FINAL.md -->

## 10 — Informe final de auditoría

**Fecha:** 2026-12-18 · **Tipo:** auditoría integral de solo lectura · **Repositorio:** `C:\Users\Admin\Documents\Proyectos\Credibas` · **Entorno inspeccionado:** código fuente, 20 migraciones, documentación y entorno local de desarrollo (sin datos productivos).

---

### 1. Qué se auditó y cómo

- **Descubrimiento:** árbol de `src/` (cliente React/Vite, Worker Hono, shared con finanzas/validación/RBAC, migraciones D1, jobs/queues, tests y docs).
- **Módulos:** inventario completo en [01-INVENTARIO-MODULOS.md](./01-INVENTARIO-MODULOS.md) y auditoría funcional en [02-AUDITORIA-FUNCIONAL.md](./02-AUDITORIA-FUNCIONAL.md).
- **Finanzas:** fórmulas leídas y contrastadas con un cálculo independiente en 13 escenarios (script temporal fuera del repositorio) → [03-AUDITORIA-FINANCIERA.md](./03-AUDITORIA-FINANCIERA.md).
- **Datos:** esquema, constraints, índices, migraciones, consistencia y concurrencia → [04-AUDITORIA-BASE-DATOS.md](./04-AUDITORIA-BASE-DATOS.md).
- **Seguridad:** authn/authz, CSRF, multitenencia, archivos, webhooks, demo, cabeceras → [05-AUDITORIA-SEGURIDAD.md](./05-AUDITORIA-SEGURIDAD.md).
- **Pruebas:** ejecutadas y pendientes → [06-CASOS-DE-PRUEBA.md](./06-CASOS-DE-PRUEBA.md).
- **Hallazgos y plan:** [07-ERRORES-ENCONTRADOS.md](./07-ERRORES-ENCONTRADOS.md), [08-FUNCIONALIDADES-FALTANTES.md](./08-FUNCIONALIDADES-FALTANTES.md), [09-PLAN-DE-CORRECCION.md](./09-PLAN-DE-CORRECCION.md).

### 2. Resumen de resultados (solicitado al cierre)

1. **Módulos encontrados:** 15 áreas funcionales (público/SEO, autenticación, panel, clientes, préstamos/simulador, cuotas, pagos, cobros, caja, reportes, configuración, suscripción/planes, administración, archivos, webhooks) + jobs/crons y 20 migraciones.
2. **Módulos auditados:** todos los anteriores; caja/pagos/crédito con verificación de pruebas automatizadas y revisión de código; UI revisada por pantallas/componentes.
3. **Pruebas ejecutadas:** 84 pruebas automáticas (18 archivos, 0 fallos), `typecheck` 0, `lint` 0, 13 escenarios matemáticos independientes aprobados.
4. **Pruebas pendientes:** cobro real con proveedor (LAFISE stub), webhook de facturación de extremo a extremo, concurrencia real de pagos, envío real de correo, 2FA, restauración de backups, pentest, E2E UI y staging aislado.
5. **Errores críticos (P0):** 2 abiertos (DEP-001 y BILL-001).
6. **Errores altos (P1):** DOC-001, CI-001, OPS-001, ENV-001, FIN-001 (6).
7. **Errores medios y bajos:** P2: PAY-001, FIN-002, DB-001, SEC-001, QA-001, MAIN-001 (6); P3: UI-001, DEMO-001, TMP-001 (3). Resueltos en iteraciones previas: MOD-001, PRICING-001, DEMO-002, SB-001.
8. **Funcionalidades faltantes:** 33 capacidades en 7 dominios (originación/evaluación, productos/modalidades, mora/condonación, caja/tesorería, contabilidad/regulatorio, seguridad/identidad, plataforma) → 08.
9. **Reglas financieras que necesitan validación:** base y recálculo de mora; definición de tasa anualizada/efectiva; convención de días/feriados; política de gracia; condonación. Documentadas en 03 §4 y 00 §6.
10. **Estado real de preparación empresarial:** **Piloto controlado** — el núcleo es sólido y auditable, pero no está listo para autoservicio comercial ni clientes regulados sin cerrar P0 (host/cobro), P1 (lanzamiento, política de mora, entorno) y brechas de originación/contabilidad.

### 3. Fortalezas verificadas

- Exactitud financiera en centavos con `Decimal.js`, redondeo consistente y última cuota correctiva; suma de capital exacta.
- Idempotencia en préstamos y pagos; auditoría extensa con before/after; reversión de pagos y de arqueo con trazabilidad.
- Multitenencia por `org_id` en todas las consultas revisadas + pruebas de aislamiento; RBAC denegación por defecto con 26 permisos y límites por plan.
- Seguridad de base: PBKDF2-SHA256, cookies HttpOnly/Secure/SameSite, CSRF por origen, rate limit de login/registro/verificación, demo pública solo lectura aplicada en servidor.
- Webhook con HMAC verificado e idempotencia por `providerRef`.
- Cobertura automatizada significativa del núcleo (84 pruebas) y documentación técnica interna amplia.

### 4. Riesgos residuales clave

- **Concentración de riesgo en operación manual** de cobro de suscripciones (P0) y divergencia de despliegues (P0).
- **Política de mora no formalizada** (P1) con impacto en ingresos y reclamaciones; **concurrencia de pagos** (P2) como caso borde financiero.
- **Ausencia de originación formal** y de contabilidad/regulatorio para operar como financiera regulada (brechas P4 de alto impacto).
- **Dependencia de disciplina de código** para invariantes (sin triggers/RLS en D1), mitigada con tests.

### 5. Recomendación final

1. Ejecutar la **Ola 0** del plan (DEP-001, BILL-001, CI/ENV/DOC/OPS) antes de cualquier cliente pago.
2. Obtener decisión de negocio sobre mora y tasa; luego implementar FIN-001/FIN-002 con migración y pruebas.
3. Cerrar PAY-001/DB-001 y añadir E2E (QA-001) antes de escalar cartera.
4. Planificar producto P4 en fases, empezando por originación/evaluación y catálogo de productos.

**Conclusión:** CrediBas es un producto **real, funcional y con buena ingeniería financiera**, con los cimientos correctos para operar en un piloto acompañado; para convertirse en un SaaS financiero listo para clientes reales requiere cerrar los bloqueantes operativos (cobro/host), formalizar reglas de negocio y completar capacidades de originación, control y cumplimiento.

---

#### Anexo: índice de documentos
00-Resumen ejecutivo · 01-Inventario de módulos · 02-Auditoría funcional · 03-Auditoría financiera · 04-Auditoría de base de datos · 05-Auditoría de seguridad · 06-Casos de prueba · 07-Errores encontrados · 08-Funcionalidades faltantes · 09-Plan de corrección · 10-Informe final.

---

<!-- Fuente original: CREDIBAS_MEJORAS.md -->

## Credibas — Problemas encontrados y prioridades (mejoras)

**Fecha:** 2026-12-18
**Alcance:** hallazgos verificados en código, base de datos, documentación y sitios en vivo. La auditoría original no modificó código ni base de datos; la iteración del 2026-12-18 aplicó correcciones en los puntos 3, 4 y 5.
**Escala:** 🔴 P0 (bloquea comercialización/operación) · 🟠 P1 (alto, corregir pronto) · 🟡 P2 (medio) · ⚪ P3 (bajo / refinamiento).
**Estado de esta iteración (2026-12-18):** <span style="color:#16a34a;font-weight:600">🟢 RESUELTOS: #3, #4, #5 y #11 (consecuencia de #3)</span>. El resto sigue pendiente.

---

### 1. Cuadro resumen de prioridades

| # | Prioridad | Hallazgo | Evidencia | Impacto |
| --- | :---: | --- | --- | --- |
| 1 | 🔴 P0 | Dos orígenes productivos desincronizados; el Worker sirve un build anterior | Cabeceras en vivo; CSP `workers.dev` sin `cdn.jsdelivr.net`; `public/_headers`; `wrangler.jsonc` `APP_URL` | Gráficas del Panel rotas en `workers.dev`; SEO duplicado; confusión de entorno |
| 2 | 🔴 P0 | Cobro de suscripciones no automatizado (LAFISE es un stub) | `src/worker/services/payments/lafise.ts` lanza `PaymentProviderUnavailable`; `PAYMENTS_PROVIDER: "manual"` | No hay renovación automática; el negocio depende de aprobación manual |
| 3 | 🔴 P0 | <span style="color:#16a34a;font-weight:600">🟢 RESUELTO</span> — Se anuncian/asignan módulos no implementados | Resuelto: migración `0019_retire_unimplemented_modules.sql`, `shared/plans/metrics.ts`, `PricingLimitsReport.tsx` | Cerrado |
| 4 | 🟠 P1 | <span style="color:#16a34a;font-weight:600">🟢 RESUELTO</span> — Copy de prueba gratis inconsistente: "15 días" en SEO vs. 14 reales | Resuelto: `src/shared/seo-routes.mjs` (15 → 14) | Cerrado |
| 5 | 🟠 P1 | <span style="color:#16a34a;font-weight:600">🟢 RESUELTO</span> — La demo (solo lectura) bloquea `POST /api/subscriptions/quote` | Resuelto: allowlist de cálculo puro en `middleware/guards.ts` + prueba en `demo-mode.test.ts` | Demo cotiza sin poder escribir |
| 6 | 🟠 P1 | Documentación comercial desactualizada | `docs/SUBSCRIPTIONS.md`, `docs/PRICING-RESEARCH.md` con precios previos; `README.md` cita solo 0001–0002 | Due diligence confusa; riesgo de prometer precios erróneos |
| 7 | 🟠 P1 | CI/CD no cubre la rama operativa `preview` | `.github/workflows/ci.yml` (solo `main`/`develop` y PRs); HEAD local en `preview` | Cambios desplegados en Pages sin pasar CI |
| 8 | 🟠 P1 | Pendientes de lanzamiento: 2FA, pentest, backups probados, legal/DPA | `PRODUCTION_READINESS.md` §11 y §14; `docs/SECURITY.md` | Bloqueo para clientes reales |
| 9 | 🟠 P1 | Staging aislado no confirmado | `docs/DEPLOYMENT.md` §8.1 y auditoría previa; ambos hosts reportan `production` | Riesgo de tocar datos de producción |
| 10 | 🟡 P2 | Copy pública interna/contradictoria en Precios | `PricingPage.tsx`: "hipótesis comerciales sujetas a revisión"; FAQ "El cambio se aplica de inmediato" (requiere aprobación) | Mala impresión; expectativa incorrecta |
| 11 | 🟡 P2 | <span style="color:#16a34a;font-weight:600">🟢 RESUELTO</span> — Límite "Sucursales" visible sin funcionalidad | Resuelto: quitado de `PLAN_METRICS`/comparativa y de `plan_limits` (0019) | Cerrado |
| 12 | 🟡 P2 | CSP con `style-src 'unsafe-inline'` y estilos en línea | `public/_headers`; `PricingPage.tsx` usa `style={{…}}` | Debilita CSP |
| 13 | 🟡 P2 | Concurrencia de pagos sin bloqueo optimista | `docs/ARCHITECTURE.md` (limitación documentada) | Posible inconsistencia bajo pagos simultáneos |
| 14 | 🟡 P2 | Sin pruebas E2E automatizadas en repo | `tests/` solo unit/worker; Playwright fue manual en auditoría previa | Regresiones de UI no detectadas automáticamente |
| 15 | 🟡 P2 | Archivos muy grandes y acoplados | `SettingsPage.tsx` 1.407; `pages.css` 2.997; `components.css` 2.242 | Mantenibilidad a futuro |
| 16 | ⚪ P3 | Naming usuario/demo inconsistente y demo expirada | `suscripcion` mostraba plan "Expirada"; org "Financiera Demo" vs banner "Financiera Credibas" | Pulido de demo |
| 17 | ⚪ P3 | README/estructura documental con conteos obsoletos | `README.md` (migraciones 0001/0002; estructura) | Documentación |
| 18 | ⚪ P3 | `.gitignore`/temporales: archivo `public/og/inicio(old).png` sin seguimiento | `git status` | Limpieza de repo |

---

### 2. Detalle de hallazgos prioritarios

#### 🔴 1. Drift de despliegue entre dos orígenes productivos
- **Evidencia en vivo (2026-12-18):**
  - `workers.dev` responde `Content-Security-Policy: … script-src 'self' https://challenges.cloudflare.com; …` (sin `cdn.jsdelivr.net`).
  - `pages.dev` responde `Content-Security-Policy: … script-src 'self' https://challenges.cloudflare.com https://cdn.jsdelivr.net; …`.
  - `public/_headers` (fuente actual) sí incluye `https://cdn.jsdelivr.net`.
- **Por qué importa:** el Panel carga Chart.js desde `https://cdn.jsdelivr.net` (`src/client/lib/chartjs.ts`). En el build desplegado en `workers.dev`, esa política bloquearía la carga de Chart.js y las gráficas del Panel. Además hay dos hosts sirviendo la misma app, con `canonical`/`og:url` apuntando a `pages.dev` (`index.html`) mientras `APP_URL` en `wrangler.jsonc` apunta a `workers.dev`.
- **Remediación recomendada:**
  1. Elegir un único origen canónico (recomendado: dominio propio).
  2. Redesplegar el Worker desde el HEAD actual (para alinear CSP y build).
  3. Unificar `APP_URL`, `SITE_URL`, canonical, OG y sitemap al origen canónico.
  4. Añadir redirección 301 del host secundario al canónico.

#### 🔴 2. Cobro de suscripciones no operativo
- **Evidencia:** `src/worker/services/payments/lafise.ts` devuelve `PaymentProviderUnavailable` ("adaptador pendiente / faltan credenciales"); `wrangler.jsonc` `PAYMENTS_PROVIDER: "manual"`; `docs/SUBSCRIPTIONS.md` indica flujo manual con aprobación administrativa.
- **Por qué importa:** sin pasarela o débito recurrente, la renovación depende de que un administrador verifique pagos a mano. El "motor de cobro recurrente" (`services/billing-cycle.ts`) existe y está probado, pero su proveedor real no cobra.
- **Remediación:** contratar/validar un proveedor que acepte negocios en Nicaragua, implementar el adaptador (charge/getCharge/webhook) detrás de la interfaz ya existente `PaymentProvider`, y dejar el flujo manual como respaldo. Mientras tanto, formalizar el proceso operativo de renovación (recordatorios + conciliación).

#### 🔴 3. Funcionalidades anunciadas o asignadas sin implementar — <span style="color:#16a34a;font-weight:600">🟢 RESUELTO</span>

> **Resolución (2026-12-18).** Migración `migrations/0019_retire_unimplemented_modules.sql`: `cobranza_avanzada` queda **inactiva** (is_active=0) y sin `plan_modules`; se eliminan `subscription_modules` de ese módulo; se corrige `plans.features_json` de Professional (ya no anuncia "Cobranza avanzada", solo "Control de caja incluido"); se eliminan los límites `branches` de `plan_limits`. En código: se quita `branches` de `PLAN_METRICS` (`src/shared/plans/metrics.ts`) y se filtra `PricingLimitsReport.tsx` a métricas conocidas. `docs/PLANES-Y-MODULOS.md` actualizado. Con esto ya no se asigna ni se anuncia ningún módulo/límite no implementado.

- **`cobranza_avanzada` (rutas, GPS, WhatsApp):** incluida en `plan_modules` para Professional y Business (`migrations/0014_plans_2026.sql`), y descrita en `features_json` del plan Professional ("Cobranza avanzada y control de caja incluidos"). Sin embargo, no existe ninguna ruta que use `requireModule('cobranza_avanzada')`; solo hay catálogo (`modules`). Evidencia: búsqueda global de `cobranza_avanzada` solo aparece en datos/catálogo/`PricingLimitsReport`.
- **`sucursales`:** `PLAN_METRICS` (`src/shared/plans/metrics.ts`) incluye `branches`; `PricingPage` arma la comparativa con `PLAN_LIMIT_ROWS` (todas las métricas), y `/app/suscripcion` muestra "Sucursales 1 / 2". No hay módulo ni datos que lo soporten (`docs/PLANES-Y-MODULOS.md` lo reconoce).
- **Roles personalizados:** no existe creación de roles; solo edición de permisos de los 5 roles del sistema.
- **Impacto:** riesgo comercial (cliente paga por lo que no recibe) y legal.
- **Remediación:** o bien completar la funcionalidad, o bien retirar del catálogo comercial y de `features_json`/métricas mientras no exista. No anunciar en la web.

#### 🟠 4. "Prueba gratis 15 días" en SEO — <span style="color:#16a34a;font-weight:600">🟢 RESUELTO</span>

> **Resolución (2026-12-18).** `src/shared/seo-routes.mjs`: ambas menciones cambiadas a "14 días", alineadas con `0011`, `OnboardingPage`, `RegisterPage`, `LandingPage` y `/api/public/plans` (`trialDays: 14`).

- **Evidencia:** `src/shared/seo-routes.mjs` contiene "Prueba gratis 15 días" y "prueba de 15 días"; el HTML servido en vivo lo refleja. El producto aplica **14 días** (`migrations/0011_usage_and_retention.sql`, `OnboardingPage`, `RegisterPage`, `LandingPage`, `trialDays: 14` en `/api/public/plans`).
- **Remediación:** unificar a 14 en `seo-routes.mjs` y regenerar metas/OG.

#### 🟠 5. Demo bloquea una operación de solo lectura (quote) — <span style="color:#16a34a;font-weight:600">🟢 RESUELTO</span>

> **Resolución (2026-12-18).** `src/worker/middleware/guards.ts`: se añadió `DEMO_SAFE_COMPUTE_PATHS = ['/api/subscriptions/quote']`. La demo puede cotizar (cálculo puro, sin persistencia) pero **sigue rechazando por defecto cualquier otra escritura** (`demo_read_only`), incluido `POST /api/subscriptions/request`. Cubierto por la prueba nueva en `tests/worker/demo-mode.test.ts` (quote 200 + request 403).

- **Evidencia:** `blockDemoWrites` (`src/worker/middleware/guards.ts`) rechaza toda escritura salvo una lista permitida; `POST /api/subscriptions/quote` no está exenta. Observado en `/app/suscripcion` de la demo: error 403 en consola al renderizar el constructor "Arma tu plan".
- **Remediación:** permitir `POST /api/subscriptions/quote` en demo (es de cómputo, no persiste) o exponer el cálculo por GET; alternativamente, ocultar el constructor en modo demo.

#### 🟠 6. Documentación desalineada
- `docs/SUBSCRIPTIONS.md` y `docs/PRICING-RESEARCH.md` describen precios anteriores (Starter $9.90, Professional $24.90, Business $49.90). La escalera vigente es de 5 planes: Solo $10, Starter $14.90, Professional $39.90, Business $79.90 (`0014`, `/api/public/plans`).
- `README.md` describe `migrations/` como `0001_core.sql, 0002_seed.sql`; existen 18 migraciones.
- **Remediación:** actualizar docs y fijar una única fuente de verdad (la ya existente `docs/PLANES-Y-MODULOS.md`).

#### 🟠 7. CI/CD y rama operativa
- `ci.yml` se dispara con push a `main`/`develop` y PRs; `deploy.yml` solo en `main`. La rama de trabajo actual es `preview`, que es la que construye Cloudflare Pages (según `docs/DEPLOYMENT.md` §8.1). Un push directo a `preview` no ejecuta CI.
- **Remediación:** incluir `preview` en `ci.yml`, o normalizar el flujo para desplegar solo desde `main` tras CI verde.

#### 🟠 8. Pendientes de lanzamiento (externos)
- 2FA, pentest, prueba de restauración de backups (RTO/RPO), revisión legal/términos/DPA, alertas/runbook, verificación de Turnstile en producción. Evidencia: `PRODUCTION_READINESS.md` §11/§14 y `docs/SECURITY.md`.

#### 🟠 9. Aislamiento de staging
- Ambos hosts responden `environment: "production"`. La documentación exige que Pages use D1/R2/Queues de staging aislados. No se pudo verificar desde el exterior que existan recursos separados. **Confirmar bindings de Pages** antes de cualquier dato real.

---

### 3. Mejoras de calidad y pulido (P2/P3)

- **Copy pública (`PricingPage.tsx`):** retirar "hipótesis comerciales sujetas a revisión" (texto interno que transmite inseguridad) y alinear el FAQ "El cambio se aplica de inmediato" con el flujo real (solicitud → aprobación administrativa).
- **CSP:** migrar estilos en línea a clases y quitar `'unsafe-inline'` de `style-src` cuando sea viable.
- **Concurrencia de pagos:** implementar bloqueo optimista por versión de préstamo (ya anotado en `docs/ARCHITECTURE.md`).
- **Pruebas E2E:** añadir Playwright con flujos críticos (registro, onboarding, cliente, préstamo, pago, reversión, cierre de caja) en CI.
- **Mantenibilidad:** dividir `SettingsPage.tsx` (1.407 líneas) y las hojas CSS grandes (`pages.css` 2.997, `components.css` 2.242) en módulos más pequeños.
- **Demo:** alinear nombre ("Financiera Demo" vs banner "Financiera Credibas"), renovar el período de la suscripción demo y ocultar acciones de escritura en lugar de mostrar botones que devolverán 403.
- **Repo:** eliminar/ignorar `public/og/inicio(old).png`; actualizar `README.md`.

---

### 4. Lo que ya está bien (para no romperlo)

- Arquitectura por capas clara y reutilización de componentes (regla 0.2 aplicada en Caja/Reportes/Configuración).
- Multi-tenancy estricta (`org_id` de sesión, 404 en cruces) con pruebas de aislamiento.
- Motor financiero puro y probado (17 pruebas unitarias) y pruebas de integración en el runtime real de Workers.
- Seguridad de base sólida: PBKDF2, sesión hasheada, CSRF, rate limiting, Zod, SQL parametrizado, validación de archivos por magic bytes, cabeceras.
- Límites y planes controlados por datos en D1 y verificados en backend (`402 plan_limit_reached`), con middleware de suscripción escribible.
- Documentación técnica extensa y auditoría previa trazable (`PRODUCTION_READINESS.md`, `docs/*`).

---

### 5. Plan de acción sugerido (orden de ejecución)

1. **Inmediato (P0):** unificar origen/despliegue y redesplegar Worker; retirar o completar módulos no implementados; definir estrategia de cobro (proveedor o proceso manual formal).
2. **Corto plazo (P1):** corregir copy "15 días", demo/quote, documentación de precios, incluir `preview` en CI, confirmar staging aislado.
3. **Mediano plazo (P1/P2):** 2FA, backups probados, pentest, CSP sin `unsafe-inline`, bloqueo optimista en pagos, E2E automatizado.
4. **Continuo (P2/P3):** refactor de archivos grandes, pulido de demo y limpieza de repo.

---
