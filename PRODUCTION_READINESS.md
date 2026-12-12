# Auditoría de preparación para producción — Credibas

**Fecha:** 2026-12-09  
**Rama auditada:** `preview` (commit `ef23267`)  
**Repositorio:** `EdgardSk8/Credibas`  
**Alcance:** frontend, Worker/API, D1, R2, Queues, cron, autenticación, multi-tenancy, operaciones financieras, suscripciones, despliegue, observabilidad, legal y pruebas.  
**Referencias:** Production Readiness Checklist, OWASP ASVS 5.0, OWASP Cheat Sheet Series, OWASP Multi-Tenant Security Cheat Sheet y Lighthouse.

> **No se modificó código de aplicación durante la auditoría original.** Solo se creó este informe. La sección 11 registra la remediación P0 posterior. El árbol de trabajo ya tenía cambios de UI sin commit antes de la auditoría (`Field.tsx`, `Modal.tsx`, `DashboardPage.tsx`, `PaymentModal.tsx`, `ReportsPage.tsx`, estilos, `subscriptions.ts` y `PricingLimitsReport.tsx`).

---

## 1. Veredicto

### **NO GO para lanzamiento comercial con clientes reales.**

Credibas tiene una base técnica considerable: 47 pruebas pasan, typecheck/lint/build pasan, no hay vulnerabilidades en dependencias de producción y Lighthouse obtiene 93–99 en rendimiento y 100 en SEO. Sin embargo, hay bloqueadores que impiden operar con dinero y datos reales:

1. **El despliegue de producción está roto:** el Worker declarado en `APP_URL` devuelve 404 y el workflow de despliegue falla antes de desplegar.
2. **El sitio público `credibas.pages.dev` usa la D1 de producción** y responde con `environment: production`; no existe un entorno de staging aislado.
3. **Los reportes financieros son inconsistentes:** los recargos por mora no se incluyen en el saldo pendiente de varios reportes, el “capital recuperado” incluye pagos revertidos y varios reportes mezclan NIO/USD y usan UTC en lugar de la zona horaria del negocio.
4. **Las operaciones financieras no son idempotentes ni totalmente atómicas:** pagos, movimientos de caja, reamortizaciones y cobros recurrentes pueden quedar en estados inconsistentes ante reintentos o concurrencia.
5. **Los planes no bloquean módulos:** un plan Starter puede usar Caja y Cobranza, y se anuncian “Sucursales” y “Roles personalizados” que no están implementados.
6. **Faltan controles de lanzamiento:** revisión legal, restauración de backups probada, 2FA, pentest, alertas y runbook de incidentes.

**GO condicionado únicamente para un piloto interno controlado**, sin clientes reales ni cobros reales, después de cerrar los P0 indicados abajo.

---

## 2. Resultados automatizados y evidencia de ejecución

| Comprobación | Resultado | Evidencia |
|---|---|---|
| `npm run typecheck` | **Aprobado** | Exit 0, sin errores de TypeScript. |
| `npm run lint` | **Aprobado** | Exit 0, ESLint sobre `src` y `tests`. |
| `npm test` | **Aprobado** | 8 archivos, **47 pruebas**, 14.93 s. |
| `npm run build` | **Aprobado** | Worker 636.85 kB (gzip 149.75 kB); cliente principal 380.63 kB (gzip 114.80 kB); 46 source maps de cliente. |
| `npm audit --omit=dev` | **Aprobado** | 0 vulnerabilidades en dependencias de producción. |
| `npm audit` | **Fallido (solo desarrollo)** | 7 avisos: 1 crítico (`cross-spawn`), 5 altos (`wrangler`, `miniflare`, `ws`, plugins de Cloudflare), 1 bajo (`minimatch`); `fixAvailable=true`. |
| Lighthouse móvil, preview local `/` | 94 Performance / 94 Accessibility / 96 Best Practices / 100 SEO | LCP 1.2 s, TBT 230 ms, CLS 0.077. |
| Lighthouse móvil, preview local `/precios` | 98 / 94 / 96 / 100 | LCP 1.2 s, TBT 160 ms, CLS 0.001. |
| Lighthouse móvil, producción Pages `/` | 93 / 94 / 96 / 100 | LCP 1.0 s, TBT 300 ms, CLS 0. |
| Lighthouse móvil, producción Pages `/precios` | 99 / 94 / 96 / 100 | LCP 1.0 s, TBT 150 ms, CLS 0. |
| Fallos Lighthouse | **Fallido** | `color-contrast`, `heading-order` y `errors-in-console` (401 de `/api/auth/me`). |
| CI (`ci.yml`) | **Aprobado** | Última ejecución de CI: success (run 44929943169). |
| Deploy (`deploy.yml`) | **Fallido** | Run 44929943170: falla en “Migraciones D1”; “Desplegar Worker” queda skipped. |

### 2.1 Causa del fallo de despliegue

El job `136924144235` falla en el paso `Migraciones D1` con:

> `In a non-interactive environment, it's necessary to set a CLOUDFLARE_API_TOKEN environment variable for wrangler to work.`

El workflow pasa `${{ secrets.CLOUDFLARE_API_TOKEN }}` a `cloudflare/wrangler-action@v3`, pero el valor no está configurado en el entorno `production`. Por eso las migraciones no se aplican y el paso de despliegue nunca se ejecuta.

---

## 3. Estado real de los entornos públicos

| URL / comprobación | Resultado | Evidencia |
|---|---|---|
| `https://credibas.osais1000.workers.dev/` | **404** | `APP_URL` declarada en `wrangler.jsonc`, pero no sirve la SPA. |
| `https://credibas.osais1000.workers.dev/api/public/health` | **404** | La API no responde en la URL declarada como producción. |
| `https://credibas.osais1000.workers.dev/sitemap.xml` | **404** | Sin sitemap en el Worker. |
| `https://credibas.osais1000.workers.dev/robots.txt` | **200, contenido de Cloudflare Content Signals** | No es el `robots.txt` de Credibas. |
| `https://credibas.osais1000.workers.dev/.well-known/security.txt` | **404** | No existe `security.txt`. |
| `https://credibas.pages.dev/` | **200** | La app real está sirviéndose desde Pages. |
| `https://credibas.pages.dev/api/public/health` | **200, `environment: production`** | Pages está usando configuración de producción. |
| `https://credibas.pages.dev/assets/index-BnjD_pU3.js.map` | **200, 2.25 MB, 129 fuentes con `sourcesContent`** | Source map público y referenciado por el JS (`//# sourceMappingURL=...`). |
| `https://credibas.pages.dev/app` | **200, sin `X-Robots-Tag`; meta `robots=index, follow`** | `/app/*` no cubre `/app` exacto. |
| `https://credibas.pages.dev/app/` | **200, `X-Robots-Tag: noindex, nofollow`** | Solo la variante con slash queda protegida. |
| `https://credibas.pages.dev/admin` | **200, sin `X-Robots-Tag`** | Mismo problema de coincidencia exacta. |
| `https://credibas.pages.dev/.well-known/security.txt` | **200, `text/html` (SPA fallback)** | No es un `security.txt` válido. |
| `https://credibas.pages.dev/sitemap.xml` | **200, `application/xml`** | Sitemap público correcto. |
| `https://credibas.pages.dev/robots.txt` | **200, `text/plain`** | `Disallow: /app`, `/admin`, `/api`. |
| Headers de Pages | **CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy y Permissions-Policy presentes** | CSP incluye `style-src 'self' 'unsafe-inline'`. |

### 3.1 Contradicción de entorno

`docs/DEPLOYMENT.md` §8.1 afirma que el proyecto Pages de pruebas usa **D1 `credibas-db` (la base de producción)** y R2 `credibas-files`. El health público de Pages responde `environment: production`. Por tanto:

- No hay separación entre “sitio de pruebas” y producción.
- Cualquier prueba manual contra Pages puede leer o modificar datos reales.
- El origen canónico (`SITE_URL` por defecto y `robots.txt`) apunta a Pages, mientras `APP_URL` apunta al Worker roto.

---

## 4. Hallazgos críticos

| ID | Prioridad | Hallazgo | Evidencia | Impacto | Remediación recomendada |
|---|---|---|---|---|---|
| **F-01** | **P0** | El Worker de producción no sirve la app ni la API y el deploy falla. | `https://credibas.osais1000.workers.dev/` y `/api/public/health` → 404; run 44929943170, job 136924144235; `deploy.yml` líneas 28–44. | No hay producción funcional; los usuarios no pueden entrar ni operar. | Configurar `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID` en el entorno `production`; corregir `APP_URL`; ejecutar migraciones y deploy; verificar `/` y `/api/public/health` 200. |
| **F-02** | **P0** | Pages público usa D1 de producción; no hay staging aislado. | `docs/DEPLOYMENT.md` §8.1; health Pages `environment: production`; `wrangler.jsonc` con ID real de D1. | Pruebas, demos o cambios de preview pueden afectar datos reales; riesgo de corrupción y fuga. | Crear D1/R2 de staging separados; prohibir bindings de producción en Pages preview; promover solo desde staging verificado. |
| **F-03** | **P0** | Reportes financieros inconsistentes. | `reports.ts:34` suma `payment_allocations` sin `p.status='confirmed'`; `OUTSTANDING_SQL` en `loans.ts:66` excluye `late_fee_accrued_cents`; `clients.ts:163-210` también; `reports.ts:224,272` usa `date('now')`; `reports.ts:295,305` no filtran moneda. | Saldos, cartera, mora, aging, caja y dashboard pueden estar equivocados; decisiones de crédito y cobro incorrectas. | Unificar una única definición de saldo (incluyendo mora), filtrar pagos confirmados, separar NIO/USD y usar la zona horaria del negocio; agregar pruebas de reconciliación. |
| **F-04** | **P0** | Pagos, caja y cobros recurrentes no son idempotentes/atómicos. | `payment-service.ts:78-210` y `310-350`; `payments.ts:156-228` y `285-342`; `cash.ts:43-85`; `routes/cash.ts:45-150`; `billing-cycle.ts:167-219`; `subscriptions.ts:404`; `admin.ts:507-531`. | Reintentos o concurrencia pueden duplicar pagos, dejar caja descuadrada, revertir dos veces, no extender la suscripción o dejar intentos colgados. | Idempotency keys por pago/préstamo; transacción única pago+asignaciones+caja; bloqueo optimista por versión de préstamo; cierre de caja atómico; máquina de estados de billing con reconciliación. |
| **F-05** | **P0** | Los planes no bloquean módulos y se anuncian funciones no implementadas. | Búsqueda de `subscription_modules` solo en billing/config/pricing, no en rutas; `PricingPage.tsx:8-19`; `usePlans.ts:26-45`; `0005_modules_addons.sql:100` (“sucursales… todavía no está implementado”); `0002_seed.sql:47` trial 14 días vs “15 días”. | Starter puede usar Caja/Cobranza; clientes pueden pagar por Sucursales/Roles personalizados inexistentes; riesgo comercial y legal. | Implementar `requireModule`/feature flags en rutas y UI, o retirar las afirmaciones; corregir trial a 14/15 de forma consistente. |
| **F-06** | **P1** | Referencias cruzadas entre organizaciones en Cobranza. | `routes/collections.ts:93-100` permite `collectorMemberId` sin validar organización; `repositories/collections.ts` `updateAssignment`; `routes/collections.ts:128-160` no valida `loanId`/`assignmentId`. | Un usuario puede enlazar su asignación a un miembro de otro tenant y ver su nombre; integridad multi-tenant comprometida. | Validar que cliente, préstamo, asignación y collector pertenezcan a `orgId`; usar FK compuestas o checks; añadir pruebas negativas. |
| **F-07** | **P1** | Source maps de producción públicos. | `vite.config.ts:17` `sourcemap: true`; `dist/client/assets/*.map`; Pages sirve `index-BnjD_pU3.js.map` 200 con 129 fuentes y `sourcesContent`; no se encontraron marcadores de secretos de servidor en el mapa. | Divulgación de código cliente, endpoints, reglas y comentarios; facilita ingeniería social y ataque dirigido. | `sourcemap: false` en producción o `hidden` + carga privada a observabilidad; bloquear `*.map` en `_headers`. |
| **F-08** | **P1** | Legal y privacidad sin aprobación. | `LegalPage.tsx` muestra “debe ser revisado por asesoría legal antes de su publicación definitiva”; `docs/SECURITY.md` riesgo 6; `README.md` pendiente 4. | No se puede comercializar ni tratar datos personales con seguridad jurídica. | Revisión legal, DPA, subencargados, retención, derechos de titulares y política de cookies. |
| **F-09** | **P1** | Sin backups restaurados, 2FA, pentest ni alertas. | `docs/SECURITY.md` riesgos 2–7; `DEPLOYMENT.md` checklist; `wrangler.jsonc` solo `observability.enabled`. | Ante corrupción, brecha o caída no hay recuperación ni detección probada. | Restore drill de D1/R2, 2FA para owners/admins, pentest externo, alertas y runbook. |
| **F-10** | **P1** | Enforcement de suscripción/límites incompleto. | `assertSubscriptionWritable` solo en clients POST, loans, payments y cash open; no en PATCH/DELETE/documentos, collections, cash movements, settings, invites; `assertCanAdd` solo clients/loans; `exports_per_month`, `history_days`, `collectors`, `branches` sin uso. | Organizaciones expiradas siguen escribiendo; límites pagados no se respetan; ingreso y costos inconsistentes. | Middleware de escritura por suscripción y límites en todas las rutas; contadores de exportaciones/historial; pruebas. |
| **F-11** | **P2** | Endurecimiento de autenticación insuficiente. | `core.ts:20-53` CSRF permite requests sin Origin/Referer; `passwords.ts:7` PBKDF2 máximo 100k; `sessions.ts:28` TTL 30 días sin idle; `rate-limits.ts:54` bloqueo por identifier permite DoS. | CSRF residual, resistencia a cracking menor que OWASP, sesiones largas y bloqueo de cuentas. | Exigir `Sec-Fetch-Site`/Origin fail-closed; evaluar Argon2/scrypt o compensar; idle timeout; lockout por IP+identifier con captcha. |
| **F-12** | **P2** | Inyección HTML en correos de contacto y plantillas. | `public.ts:110-126` interpola nombre/email/mensaje en HTML; `emails.ts:50,76,94` interpola nombres/organización sin escapar; `subject` incluye nombre. | Phishing/HTML injection en correos internos y a clientes; posible header injection según proveedor. | Escapar HTML, validar CRLF en asuntos, usar plantillas con escape y límites. |
| **F-13** | **P2** | Accesibilidad y robustez de frontend. | Lighthouse: contraste y orden de encabezados; 401 en consola; no hay ErrorBoundary en `src/client/app/App.tsx`. | Usuarios con baja visión o lectores de pantalla; pantalla en blanco ante error de render. | Corregir contraste/jerarquía; manejar 401 silenciosamente en rutas públicas; añadir ErrorBoundary. |
| **F-14** | **P3** | Deuda operativa y documental. | 7 avisos dev en `npm audit`; `security.txt` ausente; `/app` exacto indexable; docs con IDs/Pages desactualizados. | Ruido de seguridad, SEO y confusión operativa. | Actualizar dependencias dev; añadir `security.txt`; corregir `_headers`; alinear docs y config. |

---

## 5. Checklist de preparación para producción

**Leyenda:** `Aprobado` = verificado con evidencia; `Fallido` = deficiencia verificada; `Pendiente` = no implementado o no verificable; `N/A` = no aplica.

### 5.1 Arquitectura y multi-tenancy

| ID | Requisito | Estado | Evidencia | Riesgo | Remediación | Prioridad |
|---|---|---|---|---|---|---|
| MT-01 | La organización activa proviene de la sesión, nunca del cliente. | Aprobado | `middleware/session.ts`; `repositories/organizations.ts`; `tests/worker/isolation-payments.test.ts`. | Bajo. | Mantener y añadir pruebas. | P2 |
| MT-02 | Rutas núcleo filtran por `org_id` (clientes, préstamos, pagos, caja, reportes). | Aprobado | Repositorios revisados; pruebas de aislamiento de clientes/préstamos/pagos. | Bajo en lo revisado. | Auditar línea por línea el resto de repositorios. | P1 |
| MT-03 | Actualización de asignaciones de cobranza valida collector del mismo tenant. | Fallido | `routes/collections.ts:93-100`; `repositories/collections.ts` `updateAssignment`. | Alto: fuga de nombre de usuario de otro tenant. | Validar `findMemberById(orgId, collectorMemberId)` antes de actualizar. | P1 |
| MT-04 | Actividades de cobranza validan cliente, préstamo y asignación del tenant. | Fallido | `routes/collections.ts:128-160`; solo valida `clientId`. | Alto: referencias cruzadas y datos corruptos. | Validar `loanId` y `assignmentId` con `orgId`; FK compuestas. | P1 |
| MT-05 | Defensa de tenant a nivel de base de datos (RLS/FK compuestas). | Pendiente | Migraciones usan FK por `id`; no hay RLS ni FK `(org_id,id)`. | Alto: un error de query puede cruzar tenants. | Añadir FK compuestas/índices y pruebas negativas. | P1 |
| MT-06 | Panel de plataforma aislado. | Aprobado | `requirePlatformAdmin`; `tests/worker/isolation-payments.test.ts` (usuario normal recibe 404). | Bajo. | Mantener. | P2 |
| MT-07 | Demo pública de solo lectura aplicada en servidor. | Aprobado | `blockDemoWrites` en `guards.ts`; `tests/worker/demo-mode.test.ts`. | Bajo. | Mantener. | P2 |
| MT-08 | RBAC verificado en backend. | Aprobado | `requirePermission`; rutas usan permisos atómicos. | Bajo. | Añadir pruebas de cada permiso. | P2 |
| MT-09 | Notificaciones no permiten modificar las de otro usuario. | Fallido | `routes/notifications.ts:51-60`: `WHERE id=? AND (user_id=? OR org_id=?)`. | Medio: IDOR de estado de lectura. | `WHERE user_id=? OR (user_id IS NULL AND org_id=?)`. | P2 |
| MT-10 | Membresía y organización activas. | Aprobado | `getMembershipContext` exige `member_status='active'`; middleware exige `org.status='active'`. | Bajo. | Mantener. | P2 |
| MT-11 | Archivos R2 aislados por organización. | Aprobado | Claves `org/<orgId>/clients/...`; `getClientDocument(orgId,id)`; descarga autenticada. | Bajo. | Mantener y probar IDOR de documentos. | P2 |
| MT-12 | Pruebas de aislamiento para todos los módulos. | Pendiente | Solo `isolation-payments.test.ts` cubre clientes/préstamos/pagos/admin. | Medio: regresiones en cobranza/caja/archivos. | Añadir pruebas para collections, cash, documents, subscriptions. | P2 |
| MT-13 | Cambio de moneda de la organización protegido. | Fallido | `organizations.ts` `updateOrganization` permite cambiar `currency` sin validar datos existentes. | Alto: reportes y saldos históricos inconsistentes. | Bloquear cambio si existen préstamos/pagos o migrar datos explícitamente. | P2 |
| MT-14 | Índices y columnas de tenant. | Aprobado | Migraciones `0001_core.sql`; índices `org_id` en tablas principales. | Bajo. | Mantener. | P2 |

### 5.2 Autenticación y sesiones

| ID | Requisito | Estado | Evidencia | Riesgo | Remediación | Prioridad |
|---|---|---|---|---|---|---|
| AU-01 | Hash de contraseña con sal y comparación en tiempo constante. | Aprobado | `lib/passwords.ts`; PBKDF2-SHA256, sal 16 B, comparación XOR. | Bajo. | Mantener. | P2 |
| AU-02 | Iteraciones de PBKDF2 según OWASP. | Fallido | `lib/passwords.ts:7`: máximo 100,000; OWASP recomienda 600,000 para PBKDF2-HMAC-SHA256. | Alto: resistencia a cracking inferior. | Evaluar Argon2/scrypt o compensar con pepper, MFA y límites; documentar riesgo aceptado. | P1 |
| AU-03 | Verificación de correo con código. | Aprobado | `auth-service.ts`; `tokens.ts`; `email-verification.test.ts`; código 6 dígitos, hash, TTL 10 min, 5 intentos, cooldown. | Bajo. | Mantener. | P2 |
| AU-04 | Rate limiting de login/registro. | Aprobado | `rate-limits.ts`; `auth-service.ts`; Turnstile. | Bajo. | Mantener. | P2 |
| AU-05 | Bloqueo de fuerza bruta sin permitir DoS de cuentas. | Fallido | `countRecentFailedAttempts` cuenta `identifier` o `ip`; 5 fallos bloquean el correo. | Medio: un atacante puede bloquear a un usuario. | Limitar por IP+identifier, usar captcha y no bloquear solo por identifier. | P2 |
| AU-06 | Reset de contraseña atómico y token hasheado. | Aprobado | `tokens.ts` `consumePasswordReset` con `UPDATE ... RETURNING`; TTL 1 h; revoca sesiones. | Bajo. | Mantener. | P2 |
| AU-07 | Abuso de reset limitado por correo. | Fallido | `requestPasswordReset` solo limita por IP (5/h); no por email. | Medio: spam de correos a una víctima. | Añadir límite por email + captcha. | P2 |
| AU-08 | Token de sesión opaco y hash en D1. | Aprobado | `sessions.ts`; token 256 bits, SHA-256 en D1. | Bajo. | Mantener. | P2 |
| AU-09 | Cookie de sesión segura. | Aprobado | `session-cookie.ts:14`: HttpOnly, Secure en HTTPS, SameSite=Lax, Path=/. | Bajo. | Considerar prefijo `__Host-`. | P3 |
| AU-10 | Expiración absoluta e inactividad. | Fallido | `sessions.ts:28`: 30 días; `last_used_at` no expira por inactividad. | Medio: sesión robada válida 30 días. | Añadir idle timeout (p. ej. 30–60 min) y renovación. | P1 |
| AU-11 | Revocación individual/global. | Aprobado | `sessions.ts`; cambio de contraseña revoca otras; reset revoca todas. | Bajo. | Mantener. | P2 |
| AU-12 | 2FA para owners/admins. | Fallido | No hay implementación. | Alto: una contraseña comprometida da acceso total. | TOTP/WebAuthn, códigos de recuperación y enforcement por rol. | P1 |
| AU-13 | Turnstile verificado en servidor y fail-closed. | Aprobado | `turnstile.ts`: en producción sin secreto lanza 503; token obligatorio. | Bajo en código. | Probar flujo real con secreto. | P1 |
| AU-14 | Secretos de Turnstile/correo/webhook configurados. | Pendiente | `wrangler.jsonc` solo tiene site key; no se puede verificar `TURNSTILE_SECRET`, `MAIL_RELAY_SECRET`, `BILLING_WEBHOOK_SECRET`. | Alto si falta Turnstile o correo. | Configurar y probar en staging; documentar rotación. | P1 |
| AU-15 | No enumeración de cuentas. | Pendiente | Registro devuelve conflicto si el correo existe; login/reset son genéricos. | Bajo. | Respuesta uniforme o rate limit por email. | P3 |
| AU-16 | Cambio de contraseña con reautenticación. | Aprobado | `auth-service.ts` `changePassword`; revoca otras sesiones. | Bajo. | Mantener. | P2 |
| AU-17 | Pruebas de autenticación. | Aprobado | `tests/worker/email-verification.test.ts`; 47 pruebas totales. | Bajo. | Añadir lockout/reset/CSRF. | P2 |

### 5.3 CSRF, API, validación y web

| ID | Requisito | Estado | Evidencia | Riesgo | Remediación | Prioridad |
|---|---|---|---|---|---|---|
| API-01 | CSRF fail-closed en métodos mutables. | Fallido | `middleware/core.ts:20-53`: si no hay `Origin` ni `Referer`, permite; SameSite=Lax mitiga parcialmente. | Medio: defensa en profundidad incompleta. | Rechazar requests sin `Sec-Fetch-Site`/Origin válido; token CSRF para acciones sensibles. | P1 |
| API-02 | SameSite como segunda barrera. | Aprobado | `session-cookie.ts`: Lax. | Bajo. | Mantener. | P2 |
| API-03 | CORS cerrado. | Aprobado | No se configura CORS; mismo origen. | Bajo. | Mantener. | P2 |
| API-04 | Validación Zod de cuerpos/query. | Aprobado | `parseBody`/`parseQuery`; esquemas en `shared/validation.ts`; rutas principales. | Bajo. | Mantener. | P2 |
| API-05 | Validación de cuerpos raw. | Fallido | `switch-org`, `accept-invitation`, `collections PATCH` usan `c.req.json` sin Zod. | Medio: tipos/valores inválidos; errores 500. | Usar Zod y whitelists. | P2 |
| API-06 | Inyección SQL. | Aprobado | SQL parametrizado en repositorios; sin interpolación de valores. | Bajo. | Mantener y añadir SAST. | P2 |
| API-07 | Inyección por ORDER BY. | Aprobado | Whitelists `SORTABLE` en clients/loans. | Bajo. | Mantener. | P2 |
| API-08 | XSS en la app. | Aprobado | React escapa; no `dangerouslySetInnerHTML`. | Bajo. | Mantener. | P2 |
| API-09 | CSP de scripts. | Aprobado | `public/_headers`: `script-src 'self'` + Turnstile + Chart.js (jsDelivr, versión fija con SRI); sin scripts inline. | Bajo. | Mantener. | P2 |
| API-10 | CSP estricta de estilos. | Pendiente | `style-src 'self' 'unsafe-inline'`. | Medio: reduce defensa XSS. | Migrar estilos inline a clases/nonces. | P2 |
| API-11 | Cabeceras de seguridad. | Aprobado | `secureHeaders` API; `_headers` assets; HSTS, XFO, nosniff, Referrer, Permissions. | Bajo. | Añadir `payment=()` a API. | P3 |
| API-12 | Límite de tamaño/rate general de API. | Pendiente | No hay límite explícito para JSON; Cloudflare aplica defaults. | Medio: abuso de CPU/DB. | Límite de body y rate limit por ruta sensible. | P2 |
| API-13 | Manejo de errores sin filtrar stack. | Aprobado | `errorHandler` devuelve código/mensaje; stack solo en logs. | Bajo. | Mantener. | P2 |
| API-14 | Webhook firmado e idempotente. | Aprobado | `webhooks.ts` HMAC-SHA256; `provider_ref` único; `0007` índice único. | Bajo en firma. | Mantener. | P2 |
| API-15 | Webhook con actualización atómica. | Fallido | `webhooks.ts:87-120`: pago, factura, activación y evento en escrituras separadas. | Alto: pago confirmado sin activar o viceversa. | Transacción/batch y reconciliación. | P1 |
| API-16 | Upload de archivos con MIME/tamaño. | Aprobado | `clients.ts:254-305`: 10 MB, whitelist MIME, nombre saneado, R2 privado. | Bajo. | Mantener. | P2 |
| API-17 | Validación de contenido real/AV. | Pendiente | Confía en `file.type`; no magic bytes ni antivirus. | Medio: archivos maliciosos. | Validar magic bytes y escanear. | P2 |
| API-18 | Formulario de contacto sin inyección HTML. | Fallido | `public.ts:110-126` interpola datos sin escapar. | Medio: phishing/HTML injection en correo interno. | Escapar y limitar; separar texto/HTML. | P2 |
| API-19 | Plantillas de correo escapadas. | Fallido | `emails.ts:50,76,94` interpola nombres/organización. | Medio: inyección en correos a clientes. | Escape HTML y validación CRLF. | P2 |
| API-20 | Demo pública resistente a abuso. | Pendiente | `public.ts:42-80`: 20 sesiones/10 min por IP; sin Turnstile. | Medio: creación masiva de sesiones/DB. | Turnstile o límite más estricto; TTL menor. | P2 |
| API-21 | `security.txt`. | Fallido | No existe; Pages devuelve HTML en `/.well-known/security.txt`. | Bajo. | Publicar `security.txt` con contacto y expiración. | P3 |

### 5.4 Operaciones financieras

| ID | Requisito | Estado | Evidencia | Riesgo | Remediación | Prioridad |
|---|---|---|---|---|---|---|
| FIN-01 | Importes enteros y tasas en bps. | Aprobado | `shared/finance`; tests de dinero/cálculos. | Bajo. | Mantener. | P2 |
| FIN-02 | Pago + asignaciones + cuotas en batch atómico. | Aprobado | `payments.ts:156-228` `db.batch`; `installmentApplyStatement` con `MIN`. | Bajo en escritura. | Mantener. | P2 |
| FIN-03 | Idempotencia de pagos. | Fallido | No hay idempotency key en `payments`; `POST /payments` puede duplicar por reintento. | Alto: doble cobro/registro. | Añadir clave idempotente por request y restricción única. | P1 |
| FIN-04 | Concurrencia de pagos. | Fallido | `payment-service.ts:78-170` lee saldo antes del batch; `ARCHITECTURE.md` reconoce asignación desactualizada. | Alto: pagos aplicados incorrectamente. | Bloqueo optimista por `schedule_version` y validación dentro del batch. | P1 |
| FIN-05 | Movimiento de caja dentro de la transacción del pago. | Fallido | `payment-service.ts:191-210` inserta caja después del pago; si falla, pago queda sin caja. | Alto: descuadre. | Incluir `cash_movements` en el mismo batch o compensar. | P1 |
| FIN-06 | Reamortización atómica con el pago. | Fallido | `payment-service.ts:210+` llama `reamortizeRemaining` después del pago. | Alto: pago aplicado sin nuevo calendario. | Mover a la misma transacción o job idempotente. | P1 |
| FIN-07 | Reversión única y auditable. | Aprobado | `payment_reversals` índice único por pago; `reversePayment` batch; auditoría. | Bajo en integridad. | Manejar colisión como 409. | P2 |
| FIN-08 | Reversión restaura mora correctamente. | Fallido | `payments.ts:314` resta `paid_late_fee_cents` pero no restaura `late_fee_accrued_cents`. | Medio: saldo posterior a reversión incorrecto. | Recalcular mora al revertir y probar. | P2 |
| FIN-09 | Una sola caja abierta por organización. | Fallido | `cash_registers` no tiene índice único parcial; `routes/cash.ts:53-56` check-then-insert. | Alto: dos cajas abiertas. | Índice único `(org_id) WHERE status='open'`. | P1 |
| FIN-10 | Cierre de caja atómico. | Fallido | `routes/cash.ts:76-110` calcula expected y `repositories/cash.ts:71` recalcula fuera de transacción. | Alto: arqueo incorrecto. | `UPDATE` con balance calculado en la misma transacción y check de filas. | P1 |
| FIN-11 | No permitir movimientos después del cierre. | Fallido | `routes/cash.ts:122-150` valida `status='open'` y luego inserta; carrera con cierre. | Alto: movimientos en caja cerrada. | Insert condicionado a caja abierta en SQL/transacción. | P1 |
| FIN-12 | Idempotencia de préstamos. | Fallido | `POST /loans` no tiene idempotency key; doble submit crea dos préstamos. | Alto: duplicidad y desembolso doble. | Clave idempotente y restricción. | P1 |
| FIN-13 | Cancelación de préstamo atómica. | Fallido | `loan-service.ts` batch de cuotas + `setLoanStatus` separado. | Medio: cuotas canceladas y préstamo activo. | Incluir status en el batch. | P2 |
| FIN-14 | Versionado de calendario. | Aprobado | `loan_schedule_versions` único `(loan_id,version)`; `createScheduleVersion` batch. | Bajo. | Mantener. | P2 |
| FIN-15 | Mora incluida en saldo pendiente. | Fallido | `OUTSTANDING_SQL` (`loans.ts:66`) excluye `late_fee_accrued_cents`; `clients.ts:163-210` también; `reports.ts` lo usa. | Alto: cartera/mora subestimadas. | Incluir mora en una definición única y probar. | P1 |
| FIN-16 | Capital recuperado correcto. | Fallido | `reports.ts:34` suma `payment_allocations` sin `p.status='confirmed'` ni fecha; incluye reversiones. | Alto: dashboard sobreestima recuperación. | Join a payments confirmados y filtrar período. | P1 |
| FIN-17 | Reportes multi-moneda. | Fallido | `getPaymentsByPeriod` y `getCashflowReport` no filtran moneda; `getMonthlySeries` tampoco. | Alto: suma NIO+USD. | Añadir filtro de moneda y pruebas. | P1 |
| FIN-18 | Reportes por zona horaria del negocio. | Fallido | `reports.ts:224,272` usa `date('now')` UTC. | Medio: aging/vencidos cambian según hora. | Pasar `today`/timezone a SQL. | P2 |
| FIN-19 | Máquina de estados de billing. | Fallido | `billing-cycle.ts:167-169` omite intentos `pending`/`confirmed`; `217-219` confirma intento y activa suscripción por separado. | Alto: cobro exitoso sin activación o intento colgado. | Transacción de confirmación+factura+activación; reconciliación. | P1 |
| FIN-20 | Una factura por período. | Fallido | `0007` crea índice no único `(subscription_id, period_start)`; `findInvoiceForPeriod` no garantiza unicidad. | Alto: facturas duplicadas en concurrencia. | Índice único parcial y `INSERT ... ON CONFLICT`. | P1 |
| FIN-21 | Webhook atómico. | Fallido | `webhooks.ts:87-120` varias escrituras separadas. | Alto: estado parcial. | Batch/transacción y reintento idempotente. | P1 |
| FIN-22 | Confirmación manual atómica. | Fallido | `admin.ts:507-531` confirma pago, marca factura y activa suscripción por separado. | Alto: pago confirmado sin activación. | Transacción y test de fallo intermedio. | P1 |
| FIN-23 | Cobro automático. | Pendiente | `PAYMENTS_PROVIDER=manual`; `lafise.ts` es stub que lanza `PaymentProviderUnavailable`. | Medio: no hay recurrencia automática. | Integrar proveedor o asumir cobro manual documentado. | P2 |
| FIN-24 | Auditoría financiera. | Aprobado | `audit_logs`; `payment_reversals`; auditoría en pagos/reversiones. | Bajo. | Definir retención. | P2 |
| FIN-25 | Pruebas financieras. | Aprobado | 47 tests, incluyendo ciclo de pagos/reversión y cálculo. | Bajo. | Añadir concurrencia/idempotencia/reconciliación. | P2 |
| FIN-26 | Fechas futuras/anómalas. | Fallido | `paymentInputSchema` acepta `paidAt` futuro; `loanInputSchema` permite desembolso futuro. | Medio: reportes y mora distorsionados. | Validar contra hoy/desembolso y documentar excepciones. | P2 |
| FIN-27 | Borrado de cliente con préstamos no activos. | Fallido | `routes/clients.ts:211-235` solo bloquea préstamos `status='active'`; defaulted se permite. | Medio: préstamos huérfanos. | Bloquear cualquier préstamo no liquidado/cancelado. | P2 |
| FIN-28 | Rendimiento de listados/exportaciones. | Fallido | `routes/clients.ts:45-66` y `108-145` hacen N+1 por cliente; exportación de 10k puede ser inviable. | Alto: timeouts y CPU. | Query agregada/JOIN y límites de exportación. | P1 |

### 5.5 Base de datos, migraciones y backups

| ID | Requisito | Estado | Evidencia | Riesgo | Remediación | Prioridad |
|---|---|---|---|---|---|---|
| DB-01 | Restricciones e índices principales. | Aprobado | `0001_core.sql`: FKs, checks, únicos e índices. | Bajo. | Mantener. | P2 |
| DB-02 | `org_id` en tablas de negocio. | Aprobado | Migraciones y repositorios. | Bajo. | Mantener. | P2 |
| DB-03 | Defensa de tenant en DB. | Pendiente | Sin RLS ni FK compuestas; solo app. | Alto. | Añadir constraints compuestas y pruebas. | P1 |
| DB-04 | Índice único de caja abierta. | Fallido | `0001_core.sql` solo índice no único `(org_id,status,opened_at)`. | Alto. | Índice parcial único. | P1 |
| DB-05 | Índice único de factura por período. | Fallido | `0007` índice no único. | Alto. | Índice único parcial. | P1 |
| DB-06 | Idempotencia de intentos de cobro. | Aprobado | `0007` índice único `(provider,idempotency_key)`. | Bajo. | Mantener. | P2 |
| DB-07 | Idempotencia de pagos de clientes. | Fallido | `payments` no tiene clave idempotente. | Alto. | Añadir columna+índice. | P1 |
| DB-08 | Migraciones en CI/CD. | Pendiente | Workflow intenta aplicar, pero falla por token; no hay staging. | Alto. | Configurar secreto y aplicar en staging primero. | P1 |
| DB-09 | Backup antes de migrar. | Fallido | `deploy.yml` aplica migraciones sin export/Time Travel. | Alto. | Export/Time Travel y verificación previa. | P1 |
| DB-10 | Restauración probada. | Pendiente | Solo documentación; sin evidencia de restore. | Alto. | Drill de restore D1/R2 y RTO/RPO. | P1 |
| DB-11 | Migraciones destructivas controladas. | Pendiente | Sin revisión formal de DROP/backfill. | Medio. | Checklist y ventana de mantenimiento. | P2 |
| DB-12 | Limpieza de tokens, sesiones y rate limits. | Aprobado | `cleanup.tokens` purga tokens, sesiones y rate limits. | Bajo. | Mantener. | P2 |
| DB-12b | Retención de audit logs y notificaciones. | Pendiente | No hay purga de `audit_logs` ni `notifications`; solo tokens/sesiones/rate limits. | Medio: crecimiento y retención indefinida. | Definir retención y job de purga. | P2 |
| DB-13 | IDs reales y documentación alineados. | Fallido | `wrangler.jsonc` tiene ID real; docs dicen placeholders. | Medio: confusión de entorno. | Actualizar docs o usar secrets/env. | P2 |
| DB-14 | Exportación/eliminación de datos. | Pendiente | XLSX parcial de clientes/préstamos/pagos; no hay borrado ni exportación completa de cuenta. | Alto legal. | Flujo de derechos de titulares y retención. | P1 |

### 5.6 Suscripciones, planes y límites

| ID | Requisito | Estado | Evidencia | Riesgo | Remediación | Prioridad |
|---|---|---|---|---|---|---|
| SUB-01 | Catálogo de planes/módulos en DB. | Aprobado | `plans`, `plan_limits`, `modules`, `plan_modules`; admin. | Bajo. | Mantener. | P2 |
| SUB-02 | Motor central de límites. | Aprobado | `services/limits.ts`; `getLimitState`; `assertCanAdd`. | Bajo. | Mantener. | P2 |
| SUB-03 | Módulos de plan bloquean rutas. | Fallido | `subscription_modules` solo se usa en billing/config/pricing; no en rutas. | Alto: features de pago gratis. | Middleware `requireModule` y UI por módulo. | P1 |
| SUB-04 | Sucursales y roles personalizados. | Fallido | `0005_modules_addons.sql:100` dice “sucursales… todavía no está implementado”; no hay tabla/UI de sucursales ni creación de roles. | Alto: publicidad engañosa. | Implementar o retirar de precios/planes. | P1 |
| SUB-05 | Prueba de 15 días consistente. | Fallido | `PricingPage.tsx` dice 15 días; `0002_seed.sql:47` `trial_days=14`; `settings.trialDays=14`. | Medio: incumplimiento comercial. | Unificar 14 o 15 y probar. | P2 |
| SUB-06 | Límites de collectors/exports/history/branches. | Fallido | `assertCanAdd` solo clients/loans; `exports_per_month`, `history_days`, `collectors`, `branches` sin enforcement; `getLimitState` branches=0. | Alto: planes no controlan uso. | Implementar contadores y checks. | P1 |
| SUB-07 | Suscripción expirada en solo lectura. | Fallido | `assertSubscriptionWritable` solo en clients POST, loans, payments y cash open; no en PATCH/DELETE/documentos/collections/cash movements/settings/invites. | Alto: escritura sin pago. | Middleware de escritura por suscripción. | P1 |
| SUB-08 | Límites resistentes a concurrencia. | Pendiente | `assertCanAdd` lee y luego inserta; dos requests pueden superar límite. | Medio. | Contador atómico/constraint. | P2 |
| SUB-09 | Solicitudes/activación de planes. | Aprobado | `subscriptions.ts`; `billing-cycle.test.ts`; admin. | Bajo. | Mantener. | P2 |
| SUB-10 | Abuso de plan gratuito. | Aprobado | `hasUsedFreePlan`; `startFreeSubscription`. | Bajo. | Mantener. | P2 |
| SUB-11 | Facturación manual. | Aprobado | `manual.ts`; admin confirma; facturas. | Bajo si el negocio acepta manual. | Documentar SLA de confirmación. | P2 |
| SUB-12 | Cobro recurrente real. | Pendiente | `lafise.ts` stub; `PAYMENTS_PROVIDER=manual`. | Medio. | Integrar proveedor o mantener manual. | P2 |
| SUB-13 | Precios definitivos. | Fallido | `PricingPage` dice “hipótesis comerciales sujetas a revisión”. | Alto comercial. | Aprobar precios y retirar disclaimer. | P1 |
| SUB-14 | Reporte de precios/límites. | Aprobado | `PricingLimitsReport.tsx`; `/api/subscriptions/config`. | Bajo. | Mantener. | P2 |
| SUB-15 | Factura anual con período correcto. | Pendiente | `createInvoice` default 30 días; admin invoice no siempre usa ciclo. | Medio. | Pasar periodStart/End según ciclo. | P2 |

### 5.7 Despliegue, infraestructura y operaciones

| ID | Requisito | Estado | Evidencia | Riesgo | Remediación | Prioridad |
|---|---|---|---|---|---|---|
| OPS-01 | Build reproducible. | Aprobado | `npm run build` exit 0. | Bajo. | Mantener. | P2 |
| OPS-02 | CI de validación. | Aprobado | `ci.yml`: typecheck, lint, test, build; run success. | Bajo. | Añadir audit/E2E. | P2 |
| OPS-03 | Deploy funcional. | Fallido | Run 44929943170; migraciones fallan por token; Worker skipped. | Crítico. | Configurar secretos y redeploy. | P0 |
| OPS-04 | `APP_URL` sirve la app. | Fallido | `credibas.osais1000.workers.dev` 404. | Crítico. | Corregir URL/deploy; verificar health. | P0 |
| OPS-05 | Staging aislado. | Fallido | Pages usa D1 de producción; docs §8.1. | Crítico. | D1/R2 staging; preview sin producción. | P0 |
| OPS-06 | Migraciones con backup. | Fallido | `deploy.yml` sin export; docs sí lo pide. | Alto. | Export/Time Travel antes de migrar. | P1 |
| OPS-07 | Canary/rollback. | Pendiente | Docs `wrangler rollback`; no automatizado. | Medio. | Version upload + promoción gradual + rollback probado. | P2 |
| OPS-08 | Secretos de producción. | Pendiente | No verificables; deploy falla por token. | Alto. | Configurar y probar Turnstile, mail, webhook. | P1 |
| OPS-09 | Bindings D1/R2/Queues. | Aprobado | `wrangler.jsonc`; build. | Bajo en config. | Verificar en producción real. | P2 |
| OPS-10 | Dominio/TLS. | Pendiente | `workers.dev`/Pages; no dominio propio. | Medio. | Dominio, DNS, Turnstile y APP_URL. | P2 |
| OPS-11 | Source maps privados. | Fallido | `vite.config.ts:17`; map público 129 fuentes. | Alto. | Desactivar/ocultar y bloquear `.map`. | P1 |
| OPS-12 | `.dev.vars` fuera de artefactos. | Fallido | Build copia `.dev.vars` (425 B) a `dist/credibas`; no se sirve como asset, pero es higiene deficiente. | Medio. | Excluir del output/CI artifacts. | P2 |
| OPS-13 | `_redirects` válido. | Corregido | `public/_redirects` eliminado: el Worker usa `not_found_handling: single-page-application` y Pages lo regenera en el postbuild cuando `CF_PAGES=1`. | Bajo. | — | P3 |
| OPS-14 | Assets/SEO shells. | Aprobado | `seoShells`; 12 HTML + sitemap; build. | Bajo. | Mantener. | P2 |
| OPS-15 | Pages Functions reutiliza app. | Aprobado | `functions/api/[[route]].ts` importa `app`. | Bajo. | Mantener. | P2 |
| OPS-16 | Docs alineadas con config. | Fallido | Docs dicen placeholders; `wrangler` tiene ID real; docs dicen Pages preview con D1 producción. | Alto. | Actualizar y separar entornos. | P2 |
| OPS-17 | Observabilidad habilitada. | Aprobado | `wrangler.jsonc` `observability.enabled`. | Bajo. | Mantener. | P2 |
| OPS-18 | Alertas/monitoreo. | Pendiente | No hay alertas, dashboards, SLO ni on-call. | Alto. | Alertas de errores, latencia, cola, billing y DB. | P1 |
| OPS-19 | Backups/restore. | Pendiente | Sin restore probado. | Alto. | Drill y documentación. | P1 |
| OPS-20 | Incident response. | Pendiente | `security@credibas.app` existe; no hay runbook. | Medio. | Runbook, severidades, comunicación. | P1 |
| OPS-21 | Soporte/SLA. | Pendiente | Contacto por correo; sin SLA. | Medio. | Definir soporte y tiempos. | P2 |

### 5.8 Frontend, SEO y accesibilidad

| ID | Requisito | Estado | Evidencia | Riesgo | Remediación | Prioridad |
|---|---|---|---|---|---|---|
| FE-01 | Rendimiento. | Aprobado | Lighthouse 93/99; LCP 1.0 s; CLS 0. | Bajo. | Mantener y vigilar. | P2 |
| FE-02 | Accesibilidad. | Fallido | Lighthouse 94; contraste y orden de encabezados. | Medio. | Corregir colores y jerarquía h1→h2→h3. | P2 |
| FE-03 | Best practices. | Fallido | 96; 401 en consola desde `/api/auth/me`. | Bajo. | Evitar `/me` en rutas públicas o manejarlo sin error de red. | P2 |
| FE-04 | SEO. | Aprobado | 100; sitemap/robots/JSON-LD. | Bajo. | Mantener. | P2 |
| FE-05 | `noindex` en app/admin. | Fallido | `/app` y `/admin` exactos sin `X-Robots-Tag`; meta index. | Medio: indexación de app. | Añadir reglas exactas `/app`, `/app/*`, `/admin`, `/admin/*` y meta noindex. | P2 |
| FE-06 | Error boundary. | Fallido | No hay ErrorBoundary en `src/client/app/App.tsx`. | Medio: pantalla en blanco. | Añadir boundary con recuperación. | P2 |
| FE-07 | CSP de estilos. | Pendiente | `style-src 'unsafe-inline'`. | Medio. | Migrar a clases/nonces. | P2 |
| FE-08 | Source maps privados. | Fallido | Map público con 129 fuentes. | Alto. | Desactivar/ocultar. | P1 |
| FE-09 | Datos sensibles en storage. | Aprobado | Solo tema en localStorage; sesión HttpOnly. | Bajo. | Mantener. | P2 |
| FE-10 | Responsive. | Pendiente | No se ejecutó matriz completa de dispositivos en esta auditoría. | Medio. | Pruebas 320/375/768/1280 + E2E. | P2 |
| FE-11 | `security.txt`. | Fallido | Ausente; Pages devuelve HTML. | Bajo. | Publicar. | P3 |
| FE-12 | Sitemap/robots. | Aprobado | `sitemap.xml` y `robots.txt` 200; rutas privadas excluidas. | Bajo. | Mantener. | P2 |
| FE-13 | Canonical/APP_URL coherentes. | Fallido | `SITE_URL` por defecto Pages; `APP_URL` workers.dev roto. | Medio. | Unificar dominio canónico. | P2 |

### 5.9 Legal, privacidad y cumplimiento

| ID | Requisito | Estado | Evidencia | Riesgo | Remediación | Prioridad |
|---|---|---|---|---|---|---|
| LEG-01 | Términos de servicio aprobados. | Fallido | `LegalPage.tsx` incluye advertencia de revisión legal pendiente. | Alto. | Revisión y aprobación legal. | P1 |
| LEG-02 | Política de privacidad aprobada. | Fallido | Misma advertencia; contenido genérico. | Alto. | Revisión legal y DPA. | P1 |
| LEG-03 | Revisión legal. | Pendiente | `README`/`SECURITY` la listan pendiente. | Alto. | Abogado con experiencia en Nicaragua. | P1 |
| LEG-04 | Encargados/subencargados. | Pendiente | Privacy menciona Cloudflare/correo; sin contratos/DPA. | Alto. | DPA y lista de subencargados. | P1 |
| LEG-05 | Derechos de titulares. | Fallido | No hay flujo de acceso/rectificación/eliminación completo. | Alto. | Procedimiento y herramientas. | P1 |
| LEG-06 | Retención. | Pendiente | Privacy genérica; audit logs/notifications sin purga. | Medio. | Política y jobs de retención. | P2 |
| LEG-07 | Consentimiento de cookies. | N/A | Solo cookie esencial; no analytics. | Bajo. | Reevaluar si se añade analytics. | P3 |
| LEG-08 | Notificación de brechas. | Pendiente | Sin runbook. | Alto. | Plan legal/técnico. | P1 |
| LEG-09 | Contacto de seguridad. | Aprobado | `seguridad@credibas.app` en `SECURITY.md`. | Bajo. | Mantener. | P2 |
| LEG-10 | Contacto de privacidad. | Aprobado | `tellezsoftware@gmail.com` en privacy. | Bajo. | Usar correo corporativo. | P3 |
| LEG-11 | Exportación/eliminación de cuenta. | Pendiente | XLSX parcial; sin exportación ni borrado completo de cuenta. | Alto. | Implementar y documentar. | P1 |
| LEG-12 | Cancelación/reembolsos. | Pendiente | FAQ menciona cancelación; sin política formal. | Medio. | Política comercial. | P2 |
| LEG-13 | SLA. | Pendiente | Sin SLA. | Medio. | Definir disponibilidad/soporte. | P2 |
| LEG-14 | Menores/uso B2B. | Pendiente | No documentado. | Bajo. | Restringir a mayores/negocios. | P3 |

### 5.10 Pruebas, calidad y dependencias

| ID | Requisito | Estado | Evidencia | Riesgo | Remediación | Prioridad |
|---|---|---|---|---|---|---|
| QA-01 | TypeScript. | Aprobado | `npm run typecheck` exit 0. | Bajo. | Mantener. | P2 |
| QA-02 | Lint. | Aprobado | `npm run lint` exit 0. | Bajo. | Mantener. | P2 |
| QA-03 | Pruebas unitarias/integración. | Aprobado | 47 tests, 8 archivos. | Bajo. | Mantener. | P2 |
| QA-04 | Cobertura medida. | Pendiente | No hay reporte de cobertura. | Medio. | Añadir coverage y umbral. | P2 |
| QA-05 | E2E/navegador. | Pendiente | No hay Playwright/Cypress. | Alto. | Flujos críticos auth/pagos/caja. | P1 |
| QA-06 | Carga/estrés. | Pendiente | No se ejecutó. | Alto. | k6/artillery en staging. | P1 |
| QA-07 | SAST/DAST/pentest. | Pendiente | No se ejecutó. | Alto. | SAST + pentest externo. | P1 |
| QA-08 | Auditoría de dependencias de producción. | Aprobado | `npm audit --omit=dev`: 0. | Bajo. | Mantener. | P2 |
| QA-09 | Auditoría de dependencias de desarrollo. | Fallido | 7 avisos dev (1 crítico, 5 altos, 1 bajo). | Medio. | Actualizar toolchain; no afecta runtime. | P2 |
| QA-10 | Auditoría en CI. | Pendiente | No hay `npm audit` en CI. | Medio. | Añadir gate. | P2 |
| QA-11 | Lighthouse CI. | Pendiente | Ejecución manual. | Medio. | Añadir presupuesto/CI. | P2 |
| QA-12 | Aislamiento multi-tenant completo. | Pendiente | Solo clients/loans/payments/admin. | Alto. | Pruebas para collections/cash/files. | P1 |
| QA-13 | Concurrencia/idempotencia. | Pendiente | No hay pruebas de dos pagos/cobros simultáneos. | Alto. | Tests de carrera y reconciliación. | P1 |
| QA-14 | Documentación actualizada. | Fallido | Docs dicen 21 pruebas, IDs placeholder, Pages preview con D1 producción. | Medio. | Actualizar docs. | P2 |

---

## 6. Diagnóstico final

### 6.1 ¿Está Credibas lista para recibir clientes reales?

**No.** La aplicación tiene una arquitectura razonable y buenos controles base, pero no cumple los requisitos mínimos para operar un SaaS financiero con datos y dinero reales:

- **Producción no está disponible:** el Worker declarado devuelve 404 y el deploy falla.
- **No hay separación de entornos:** Pages público usa la D1 de producción.
- **Los números pueden ser incorrectos:** mora excluida del saldo, capital recuperado con reversiones, monedas mezcladas y fechas UTC.
- **Puede haber duplicados o descuadres:** pagos, caja y billing no son idempotentes/atómicos.
- **Se cobra por funciones no implementadas:** Sucursales, roles personalizados y módulos no bloqueados.
- **Faltan requisitos de lanzamiento:** legal, backups probados, 2FA, pentest, alertas y runbook.

### 6.2 ¿Qué sí está listo?

- Motor financiero puro con pruebas.
- Autenticación base con PBKDF2, verificación de correo, rate limiting y Turnstile.
- Sesiones HttpOnly con token hasheado y revocación.
- RBAC backend y aislamiento de organización en las rutas núcleo.
- SQL parametrizado y whitelists.
- Uploads R2 privados con descarga autenticada.
- Demo de solo lectura aplicada en servidor.
- Panel de plataforma protegido con 404 para no admins.
- CI de typecheck/lint/test/build.
- SEO, sitemap, robots y rendimiento Lighthouse.
- Dependencias de producción sin vulnerabilidades conocidas.

### 6.3 Condición para un piloto interno

Se puede hacer un piloto interno **sin datos reales ni cobros reales** si se cierran primero:

1. F-01 (deploy/URL) y F-02 (staging aislado).
2. F-03/F-04 (reportes y atomicidad/idempotencia) o se limita el piloto a un conjunto pequeño con reconciliación manual.
3. F-05 (retirar o bloquear funciones no implementadas).
4. F-07 (source maps) y F-08/F-09 (legal/backups) al menos con riesgo aceptado por escrito.

---

## 7. Plan de remediación recomendado

| Fase | Trabajo | Prioridad | Esfuerzo aproximado |
|---|---|---|---|
| **Semana 1** | Configurar `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID`; corregir `APP_URL`; redeploy; verificar `/` y health; separar D1/R2 staging; desactivar source maps y `.dev.vars` del artefacto. | P0 | 1–3 días |
| **Semanas 1–2** | Corregir definición de saldo (mora), capital recuperado, monedas y timezone; pruebas de reconciliación. | P0 | 3–5 días |
| **Semanas 2–4** | Idempotencia de pagos/préstamos; transacción pago+caja+reamortización; cierre de caja atómico; billing state machine; webhook/admin confirm atómicos. | P0/P1 | 1.5–2.5 semanas |
| **Semanas 3–4** | Implementar gating de módulos/límites o retirar claims; corregir trial 14/15; bloquear escrituras en suscripción expirada. | P0/P1 | 1–2 semanas |
| **Semana 4** | Validaciones cross-tenant en collections; IDOR notifications; tests negativos. | P1 | 2–4 días |
| **Semanas 4–6** | Legal/DPA/privacidad; backup restore drill; 2FA; alertas/runbook; pentest. | P1 | 2–4 semanas |
| **Semanas 6–7** | Accesibilidad, ErrorBoundary, `security.txt`, `_headers`, docs, dependencias dev, E2E/carga. | P2/P3 | 1–2 semanas |

**Estimación gruesa:** 5–8 semanas con un desarrollador senior full-stack, apoyo de DevOps/Cloudflare y revisión legal externa; el pentest puede añadir 1–2 semanas en paralelo. No es una estimación contractual.

---

## 8. Criterios de salida para declarar “GO”

No declarar producción hasta que se cumpla todo:

- [ ] Pipeline de deploy en verde y `APP_URL` sirve `/` y `/api/public/health` con 200.
- [ ] Staging con D1/R2 separados; Pages preview no toca producción.
- [ ] Reconciliación financiera: saldo, mora, capital recuperado, monedas y timezone con pruebas.
- [ ] Idempotencia/concurrencia en pagos, caja, préstamos y billing; pruebas de fallo intermedio.
- [ ] Módulos/límites aplicados o claims retirados; trial y precios consistentes.
- [ ] Validación cross-tenant en collections y pruebas de aislamiento de todos los módulos.
- [ ] Source maps desactivados/privados; `.dev.vars` fuera de artefactos.
- [ ] Términos/privacidad aprobados; DPA y derechos de titulares.
- [ ] Backup restore probado con RTO/RPO; 2FA; pentest; alertas y runbook.
- [ ] Accesibilidad sin fallos críticos y `noindex` correcto en app/admin.

---

## 9. Limitaciones de esta auditoría

- No se ejecutó un pentest ni un análisis DAST/SAST formal.
- No se ejecutaron pruebas de carga ni de concurrencia real contra D1.
- No se probó una restauración de backup.
- No se accedió a secretos de producción ni se modificaron datos reales.
- No se revisó línea por línea el 100% de los repositorios; se priorizaron rutas y repositorios financieros, auth, multi-tenancy y despliegue.
- Lighthouse es móvil y depende de red/CDN; los valores pueden variar.
- `npm audit` de desarrollo no implica vulnerabilidad de runtime, pero afecta la cadena de build.
- Los estados “Pendiente” reflejan ausencia de evidencia o de implementación, no una suposición de que funcionan.

---

## 10. Anexo: comandos y comprobaciones ejecutadas

```text
npm run typecheck        -> exit 0
npm run lint             -> exit 0
npm test                 -> 8 files, 47 tests passed
npm run build            -> exit 0
npm audit --omit=dev     -> 0 vulnerabilities
npm audit                -> 7 dev vulnerabilities (1 critical, 5 high, 1 low)
npx lighthouse ...       -> local 94/94/96/100 and 98/94/96/100; live 93/94/96/100 and 99/94/96/100
```

Comprobaciones HTTP:

```text
GET https://credibas.osais1000.workers.dev/                    -> 404
GET https://credibas.osais1000.workers.dev/api/public/health  -> 404
GET https://credibas.pages.dev/                                -> 200
GET https://credibas.pages.dev/api/public/health               -> 200, environment=production
GET https://credibas.pages.dev/assets/index-BnjD_pU3.js.map    -> 200, 2.25 MB, 129 sources
GET https://credibas.pages.dev/app                             -> 200, no X-Robots-Tag, meta index
GET https://credibas.pages.dev/.well-known/security.txt        -> 200, text/html
```

GitHub Actions:

```text
Run 44929943170 (Deploy) -> failure
Job 136924144235         -> Migraciones D1: CLOUDFLARE_API_TOKEN no configurado
Paso Desplegar Worker    -> skipped
```

---

## 11. Estado de remediación P0 (post-auditoría)

Esta sección es un avance de remediación, no una nueva certificación. La auditoría base sigue siendo el punto de partida.

### Cerrado en código/configuración

- Source maps de cliente desactivados y eliminados del build; `.dev.vars` ya no queda en `dist`.
- Mora incluida en saldo pendiente, aging, cartera y estadísticas de cliente.
- “Capital recuperado” limitado a pagos confirmados y al período consultado.
- Reportes de dashboard, pagos, caja y series mensuales filtran por moneda.
- Aging/cartera usan la fecha local del negocio, no `date('now')` UTC.
- Idempotencia de préstamos y pagos con `idempotencyKey` y restricciones únicas.
- Pago/reversión y movimiento de caja se escriben en el mismo batch.
- Caja abierta única por organización; cierre atómico con `RETURNING`; movimientos condicionados a caja abierta.
- Billing: confirmación de intento + factura + activación en un batch; webhook crea pago/factura/activación atómicamente.
- Gating de módulos por plan en Caja, Cobranza y reportes avanzados; navegación oculta módulos no incluidos.
- Copia comercial alineada: sin Sucursales ni Roles personalizados no implementados; prueba de 14 días; reportes de cartera.
- Preflight de secretos en deploy; `SITE_URL` explícito; robots generado por build; `_headers` cubre `/app` y `/admin` exactos.
- Documentación de staging separado y ejemplo `wrangler.staging.jsonc.example`.

### Pendiente y externo

- Configurar `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID`; desplegar el Worker y verificar `/` + `/api/public/health`.
- Crear D1/R2/Queues de staging y cambiar los bindings de Pages; los docs ya lo exigen, pero la infraestructura no se creó desde este entorno.
- Reemplazar la URL rota `credibas.osais1000.workers.dev` cuando el deploy esté verde.
- Los source maps seguirán públicos en `credibas.pages.dev` hasta que se despliegue el nuevo build.
- Legal/DPA, backup restore, 2FA, pentest, alertas/runbook y proveedor de pagos real.
- ~~Pendientes P1/P2 no incluidas en esta tanda: enforcement completo de suscripción en todas las escrituras, límites de exportaciones/historial, N+1 de clientes, accesibilidad y ErrorBoundary.~~ Cerradas en la sección 14.

### Tiempo estimado para reauditar

- Revisión focalizada de P0: **1.5–2.5 horas**.
- Revisión P0 + P1: **3–4 horas**.
- Revisión completa para GO con staging, backups y evidencia externa: **4–6 horas** más el tiempo de terceros.

---

## 12. Continuación mañana

### 12.1 Antes de tocar producción

- [ ] No pegar secretos en el chat. Configurarlos en GitHub/Cloudflare.
- [ ] En GitHub → Settings → Environments → `production`, crear `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID`.
- [ ] El token debe permitir Workers Scripts, D1, R2 y Queues sobre la cuenta correcta.
- [ ] Definir la variable `APP_URL=https://credibas.osais1000.workers.dev` en el entorno `production` (o el dominio final).
- [ ] Confirmar que el environment tenga protección/approval si se desea revisar antes de desplegar.

### 12.2 Crear staging aislado

```powershell
npx wrangler d1 create credibas-staging
npx wrangler r2 bucket create credibas-files-staging
npx wrangler queues create credibas-jobs-staging
npx wrangler queues create credibas-jobs-staging-dlq
Copy-Item wrangler.staging.jsonc.example wrangler.staging.jsonc
```

Luego:

1. Reemplazar `REPLACE_WITH_STAGING_D1_ID` por el ID de `credibas-staging`.
2. Ajustar `APP_URL` al preview real.
3. Poner una site key de Turnstile de staging.
4. Aplicar migraciones:

```powershell
npx wrangler d1 migrations apply credibas-staging --remote --config wrangler.staging.jsonc
```

5. En Cloudflare Pages → Settings → Functions → Bindings:
   - `DB` → `credibas-staging`.
   - `FILES` → `credibas-files-staging`.
   - `APP_ENV=staging`.
   - `EMAIL_PROVIDER=console` o relay de staging.
   - `PAYMENTS_PROVIDER=manual`.
   - `APP_URL=https://credibas.pages.dev`.

**Nunca** apuntar Pages a `credibas-db` ni a `credibas-files`.

### 12.3 Deploy y verificación

```powershell
npm run typecheck
npm run lint
npm test
npm run build
(Get-ChildItem dist -Recurse -Filter *.map | Measure-Object).Count  # debe ser 0
```

Después del deploy:

- `GET https://credibas.osais1000.workers.dev/` → 200.
- `GET https://credibas.osais1000.workers.dev/api/public/health` → 200.
- `GET https://credibas.pages.dev/api/public/health` → `environment: staging`.
- El JS nuevo no debe tener `.map`; el `.map` del build anterior puede quedar cacheado, así que verificar el hash nuevo.
- `GET /app` debe responder `X-Robots-Tag: noindex, nofollow`.
- Probar registro, login, negocio, cliente, préstamo, pago, caja y reportes.
- Confirmar que un plan Starter recibe `module_not_in_plan` al abrir Caja/Cobros.

### 12.4 Pendientes que no cierran el deploy

- Enforcement de suscripción expirada en **todas** las escrituras (PATCH/DELETE/documentos/configuración/invitaciones).
- Límites de `exports_per_month` y `history_days`.
- N+1 de clientes/listados y exportación masiva.
- Accesibilidad: contraste y orden de encabezados.
- ErrorBoundary global.
- `security.txt`.
- 2FA, legal/DPA, restore de backups, alertas/runbook y pentest.
- Proveedor de pagos real (LAFISE sigue bloqueado por documentación/credenciales).
- Revisión línea por línea de repositorios no auditados.

### 12.5 Reauditoría

- Enfocada en P0, una vez configurados secrets/staging: **1.5–2.5 horas**.
- P0 + P1: **3–4 horas**.
- GO completo con evidencia externa: **4–6 horas** más tiempos de terceros.

---

## 13. Referencias

- Production Readiness Checklist: https://github.com/MarinJursic/production-readiness-checklist
- OWASP ASVS 5.0: https://github.com/OWASP/ASVS
- OWASP Cheat Sheet Series: https://cheatsheetseries.owasp.org/
- OWASP Multi-Tenant Security Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html
- Lighthouse: https://github.com/GoogleChrome/lighthouse
- Documentación interna: `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/DEPLOYMENT.md`, `docs/DATABASE.md`, `docs/ENVIRONMENT.md`, `docs/PAGOS-LAFISE.md`.

---

## 14. Cierre de pendientes de la sección 12.4 (2026-12-09)

Esta tanda cierra los pendientes de código de la sección 12.4. No sustituye la reauditoría ni la evidencia externa de backups, legal, 2FA o pentest.

### Cerrado en esta tanda

| Pendiente | Cambio aplicado | Evidencia |
|---|---|---|
| Suscripción expirada en **todas** las escrituras | Middleware `requireWritableSubscription` sobre `/api/*`; solo quedan exentos auth, público, webhooks, admin y el flujo de suscripciones (pagar/reactivar/crear negocio). | `middleware/guards.ts`, `app.ts`; prueba `plan-enforcement.test.ts` (402 `subscription_inactive` en `PATCH` y lectura 200). |
| Límites de `exports_per_month` y `history_days` | Tabla `usage_counters` (migración `0011`); cupo mensual atómico (`INSERT … ON CONFLICT … WHERE amount < límite`) en los cuatro exports (clientes, préstamos, pagos, cartera XLSX); reportes recortan `from` y la serie mensual al historial del plan. | `services/limits.ts`, `routes/reports.ts`, exportadores; pruebas de cupo y de recorte (30 días → `from` calculado). |
| N+1 de clientes y exportación masiva | `getClientStatsBulk` agrega estadísticas en dos consultas por bloque de 90 IDs; la exportación de clientes topa en 5 000 filas. | `repositories/clients.ts`, `routes/clients.ts`. |
| Accesibilidad: contraste y orden de encabezados | `--text-faint` sube a 0.66 (claro) y 0.6 (oscuro); textos de acento usan `--accent-ink`; `.badge-danger` usa `--danger-text`; H2 oculto en beneficios/módulos; títulos del pie pasan a H2; el eslogan del panel de autenticación deja de ser encabezado. | Barrido automático de contraste en 7 rutas públicas + 9 privadas, en ambos temas: 0 fallos; sin saltos de nivel. |
| ErrorBoundary global | Componente que captura errores de render y ofrece recargar o volver al inicio. | `components/ui/ErrorBoundary.tsx`, `main.tsx`. |
| `security.txt` | Generado en el build con contacto, expiración a un año, idioma y canónica. | `dist/.well-known/security.txt`; `vite preview` responde `200 text/plain`. |
| 401 en consola (`errors-in-console`) | `/api/auth/me` responde `200 { user: null }` sin sesión; la SPA interpreta la ausencia de usuario como visitante. | `routes/auth.ts`, `hooks/useAuth.tsx`; prueba dedicada. |
| API-05 cuerpos JSON sin validar | Zod en `switch-org`, `accept-invitation`, `collections PATCH`, `admin/settings` y cancelación de préstamo. | `shared/validation.ts`; prueba de 400 en cuerpos inválidos. |
| API-11 `payment=()` en API | `permissions-policy` incluye `payment=()`. | `app.ts`. |
| API-12 tamaño de cuerpo | Límite de 1 MB para JSON en métodos mutables (413). | `app.ts`. |
| API-17 validación real de archivos | Firma binaria (magic bytes) obligatoria para JPG, PNG, WEBP, PDF, DOC y DOCX antes de guardar en R2. | `lib/file-type.ts`; prueba unitaria. |
| API-18/19 inyección en correos | Escapado HTML de nombres, negocios, códigos e importes; asuntos saneados contra CRLF. | `lib/html.ts`, `services/emails.ts`, `routes/public.ts`. |
| API-20 abuso de la demo | Cupo de sesiones de demo reducido a 10 por IP cada 10 minutos. | `routes/public.ts`. |
| FIN-26 fechas futuras | Pagos con `paidAt` futura y préstamos con desembolso futuro se rechazan contra la fecha local del negocio. | `routes/payments.ts`, `routes/loans.ts`. |
| FIN-27 borrado de clientes | Se bloquea cualquier préstamo no liquidado o cancelado (incluye vencidos y reestructurados). | `routes/clients.ts`; prueba dedicada. |
| DB-12b retención | El job de limpieza purga auditoría a 365 días, notificaciones cerradas a 90 días y contadores de uso antiguos. | `jobs/handlers.ts`. |
| SUB-05 prueba de 14 días | Copy público, onboarding, valor por defecto y migración `0011` alinean la prueba a 14 días. | `LandingPage`, `FeaturesPage`, `RegisterPage`, `OnboardingPage`, `routes/subscriptions.ts`. |
| SUB-15 período de factura anual | La factura manual y la aprobación de solicitudes usan el período real de la suscripción (mensual o anual). | `routes/admin.ts`. |

### Verificación ejecutada

```text
npm run typecheck  -> exit 0
npm run lint       -> exit 0
npm test           -> 11 archivos, 57 pruebas aprobadas
npm run build      -> exit 0; 0 source maps; .dev.vars fuera de dist
GET /.well-known/security.txt (preview) -> 200, text/plain
Recorrido Playwright: /, /funcionalidades, /precios, /contacto, /terminos, /privacidad, /login, /registro
  y, con sesión demo, /app y sus 10 módulos -> sin errores de consola ni 500
Contraste calculado (AA) en ambos temas -> 0 fallos
```

### Pendiente que sigue siendo externo

- Configurar `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID`, desplegar y aplicar la migración `0011`.
- Staging aislado (D1/R2/Queues) y cambio de bindings de Pages.
- Legal/DPA, restore de backups con RTO/RPO, 2FA, alertas/runbook, pentest y proveedor de pagos real.
- CSP estricta de estilos (`style-src` sin `'unsafe-inline'`): requiere migrar los estilos en línea a clases, fuera del alcance de esta tanda.
- Límite de intentos de pago (`rate limit`) por préstamo si el proveedor real lo exige.

### Producción verificada (2026-12-09, tarde)

- **Causa del 500 en login**: la D1 de producción solo tenía aplicadas las migraciones 0001–0003; el código desplegado insertaba `sessions.is_demo` (0008). Se capturó con `wrangler pages deployment tail`.
- **Migraciones aplicadas** a `credibas-db` (remoto): 0004–0011. Antes se verificó que no hubiera cajas abiertas duplicadas ni facturas duplicadas por período. Bookmark de restauración previo: `00000048-00000002-0000513c-91e8a0f8e71753482ebd61446abcb82c`.
- **Deploy del commit `61d0074`** en Pages (producción). Verificado en `credibas.pages.dev`:
  - `/` y páginas públicas 200; copy de 14 días; sin 401 en consola (`/api/auth/me` → `200 {"user":null}`).
  - `/app`, `/admin` y `/app/*` → `X-Robots-Tag: noindex, nofollow`.
  - `/.well-known/security.txt` → `200 text/plain` con contacto y expiración.
  - `/api/public/health` → `200`, `Permissions-Policy` con `payment=()`, `Cache-Control: no-store`.
  - Registro, creación de negocio y recorrido de los módulos activos del plan de prueba sin errores de consola.
- **Sigue pendiente**: el Worker `credibas.osais1000.workers.dev` (deploy.yml) continúa sin publicar y `APP_URL` sigue apuntando a esa URL; el sitio operativo es Pages.
