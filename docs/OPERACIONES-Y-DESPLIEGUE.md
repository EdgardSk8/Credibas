# Operaciones y despliegue

> Documento consolidado de Credibas. Despliegue, variables de entorno, staging, demo, correo, pagos LAFISE y preparaci?n de producci?n.
>
> Re?ne: `DEPLOYMENT.md`, `ENVIRONMENT.md`, `STAGING.md`, `DEMO.md`, `EMAIL-RELAY.md`, `PAGOS-LAFISE.md`, `PRODUCTION_READINESS.md`.

---

<!-- Fuente original: docs/DEPLOYMENT.md -->

## Despliegue

> Este documento describe el procedimiento completo. Los IDs de producción están configurados en `wrangler.jsonc`; **staging debe usar recursos D1/R2/Queues separados** y nunca reutilizar la base de producción. Ver [STAGING.md](STAGING.md).

### 1. Requisitos

- Cuenta de Cloudflare con Workers Paid (D1, Queues y Cron lo requieren para cargas reales).
- `wrangler` autenticado: `npx wrangler login`.
- Dominio (opcional al inicio; se puede usar `*.workers.dev`).

### 2. Crear recursos

```bash
# Base de datos
npx wrangler d1 create credibas-db
# Copia el database_id y reemplaza REPLACE_WITH_D1_DATABASE_ID en wrangler.jsonc

# Almacenamiento
npx wrangler r2 bucket create credibas-files

# Colas
npx wrangler queues create credibas-jobs
npx wrangler queues create credibas-jobs-dlq
```

Verifica en `wrangler.jsonc`:

- `d1_databases[0].database_id`
- `r2_buckets[0].bucket_name`
- `queues.producers` y `queues.consumers`
- `triggers.crons` (`*/15 * * * *` y `0 13 * * *`)

### 3. Migraciones

```bash
# Ensayo local
npm run db:migrate:local

# Producción (con backup previo)
npx wrangler d1 export credibas-db --remote --output backup-$(date +%Y%m%d).sql
npm run db:migrate:remote
```

La migración `0002_seed.sql` inserta permisos, planes y límites. Es idempotente por diseño (solo se ejecuta una vez por D1).

Si el sitio publica el botón **Ver demo**, siembra también la organización de demostración.
Sin ella, `POST /api/public/demo` responde `404 demo_unavailable` y la demo no abre en producción:

```bash
npm run db:seed:demo:remote
```

### 4. Secretos

```bash
npx wrangler secret put TURNSTILE_SECRET       # secreto del widget de Turnstile
npx wrangler secret put MAIL_RELAY_URL          # si EMAIL_PROVIDER=relay (ver EMAIL-RELAY.md)
npx wrangler secret put MAIL_RELAY_SECRET       # si EMAIL_PROVIDER=relay
npx wrangler secret put RESEND_API_KEY          # si EMAIL_PROVIDER=resend
npx wrangler secret put BILLING_WEBHOOK_SECRET  # cuando exista proveedor
```

La site key pública de Turnstile va como var en `wrangler.jsonc` (`TURNSTILE_SITE_KEY`); el cliente la obtiene de `/api/public/config`.

Detalle en [ENVIRONMENT.md](ENVIRONMENT.md).

### 5. Primer administrador de plataforma

Después de registrar tu cuenta y verificar el correo:

```bash
npx wrangler d1 execute credibas-db --remote \
  --command "UPDATE users SET is_platform_admin = 1 WHERE email = 'tu@correo.com'"
```

El panel estará en `/admin`.

### 6. Despliegue

```bash
npm run deploy          # build + wrangler deploy
npm run deploy:version  # version upload (sin promover)
```

El build genera:

- `dist/client` — SPA con assets, fuentes y `_headers`.
- `dist/credibas` — Worker (API, cron, queue).

### 7. Dominio y DNS

1. En Cloudflare Dashboard → Workers → `credibas` → Settings → Domains & Routes.
2. Añade `credibas.app` y `www.credibas.app` (o el dominio elegido).
3. Actualiza `APP_URL` en `wrangler.jsonc` y vuelve a desplegar.
4. Configura Turnstile para el dominio nuevo y actualiza el secreto.

### 8. GitHub Actions

Los workflows están en `.github/workflows`:

- `ci.yml`: en cada push y PR ejecuta typecheck, lint, tests y build.
- `deploy.yml`: al hacer push a `main`, despliega a producción; en PRs publica una versión de preview (requiere configurar los secretos del repositorio).

Secretos requeridos en GitHub:

| Secreto | Uso |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | Token con permisos de Workers, D1, R2 y Queues |
| `CLOUDFLARE_ACCOUNT_ID` | ID de la cuenta |

### 8.1 Sitio de pruebas en Cloudflare Pages

`https://credibas.pages.dev` es el entorno de pruebas conectado al repositorio `EdgardSk8/Credibas`.

- Proyecto Pages: `credibas`, rama de producción: `preview`. Cada push a `preview` reconstruye el sitio automáticamente; `main` queda reservado para el Worker de producción.
- Build: `npm run build`, salida `dist/client`, Node 22.
- SPA: Pages no tiene `not_found_handling`, así que el postbuild escribe `dist/client/_redirects` cuando `CF_PAGES=1`. El Worker no sube ese archivo y usa `not_found_handling`.
- API: `functions/api/[[route]].ts` reutiliza la misma app Hono del Worker.
- Bindings: **D1 y R2 de staging**, nunca `credibas-db` ni `credibas-files` de producción. Pages no soporta Queues ni Cron; `enqueueJob` omite los envíos a cola en ese entorno.
- Variables y secretos: `APP_ENV=staging`, `EMAIL_PROVIDER=console` o relay de staging, `APP_URL=https://credibas.pages.dev`, Turnstile de prueba. Se administran en el dashboard de Pages (Settings → Variables and Secrets).
- Si el proyecto Pages no tiene bindings de staging, debe pausarse: el preview no puede compartir la base de producción.

### 9. Verificación post-despliegue

1. `GET /api/public/health` responde `ok: true`.
2. Registro + verificación de correo + login.
3. Crear negocio, cliente, préstamo y pago.
4. Revisar que la cartera y los reportes cuadren.
5. Probar un cron manualmente (`wrangler dev --test-scheduled` en local) o revisar logs del Worker.
6. Confirmar que Turnstile está activo (sin token, el registro debe fallar).

### 10. Rollback

- Workers: `npx wrangler rollback` (versión anterior).
- D1: restaurar con Time Travel (`wrangler d1 time-travel restore`) o desde el export.
- Nunca revertir una migración con `DROP` en producción sin autorización y backup.

### Checklist de producción

- [ ] IDs reales en `wrangler.jsonc`
- [ ] Secretos configurados
- [ ] Migraciones aplicadas
- [ ] Primer administrador designado
- [ ] Dominio y `APP_URL` actualizados
- [ ] Turnstile verificado
- [ ] Copia de seguridad y restauración probadas
- [ ] Revisión legal de términos y privacidad
- [ ] Proveedor de pagos integrado y webhook firmado probado
- [ ] Monitoreo y alertas revisados

---

<!-- Fuente original: docs/ENVIRONMENT.md -->

## Variables de entorno

### Desarrollo local

Crea `.dev.vars` (ignorado por git) a partir de `.dev.vars.example`:

```ini
APP_ENV=development
APP_URL=http://localhost:5173
EMAIL_PROVIDER=console
PASSWORD_ITERATIONS=100000
# TURNSTILE_SITE_KEY=1x00000000000000000000AA
# TURNSTILE_SECRET=1x0000000000000000000000000000000AA
# RESEND_API_KEY=
# EMAIL_FROM=no-reply@credibas.app
# EMAIL_FROM_NAME=Credibas
# MAIL_RELAY_URL=https://script.google.com/macros/s/XXXX/exec
# MAIL_RELAY_SECRET=secreto-de-32-o-mas-caracteres
# BILLING_WEBHOOK_SECRET=
```

Con `EMAIL_PROVIDER=console`, los correos se imprimen en la consola del servidor (incluido el código de verificación): no se envía nada real. Con `EMAIL_PROVIDER=relay` se envían por un relay HTTP propio de Google Apps Script + Gmail; ver [EMAIL-RELAY.md](EMAIL-RELAY.md).

### Variables y bindings

| Nombre | Tipo | Obligatoria | Descripción |
| --- | --- | --- | --- |
| `DB` | Binding D1 | Sí | Base de datos principal. |
| `FILES` | Binding R2 | Sí | Documentos de clientes y comprobantes. |
| `JOBS` | Binding Queue | Sí | Cola de trabajos asíncronos. |
| `EMAIL` | Binding Email Service | No | Solo si `EMAIL_PROVIDER=cloudflare`. |
| `ASSETS` | Binding Assets | Auto | Lo inyecta el plugin de Vite. |
| `APP_ENV` | Var | Sí | `development`, `staging`, `production`. En `production` Turnstile es obligatorio. |
| `APP_NAME` | Var | No | Nombre visible. |
| `APP_URL` | Var | Sí | Origen público canónico; se usa en enlaces de correo y validación CSRF. |
| `EMAIL_PROVIDER` | Var | Sí | `console`, `cloudflare`, `resend` o `relay`. |
| `PAYMENTS_PROVIDER` | Var | Sí | `manual` (sin cobro automático) o `lafise`. Ver [PAGOS-LAFISE.md](PAGOS-LAFISE.md). |
| `TURNSTILE_SECRET` | Secret | Producción | Clave secreta de Turnstile. Sin ella, el registro falla cerrado en producción. |
| `TURNSTILE_SITE_KEY` | Var | Producción | Site key pública del widget; el cliente la obtiene de `/api/public/config`. |
| `RESEND_API_KEY` | Secret | No | Requerida si `EMAIL_PROVIDER=resend`. |
| `EMAIL_FROM` | Var/Secret | No | Remitente verificado del dominio. |
| `EMAIL_FROM_NAME` | Var | No | Nombre del remitente. |
| `MAIL_RELAY_URL` | Secret | No | URL `/exec` del relay de Apps Script; requerida si `EMAIL_PROVIDER=relay`. |
| `MAIL_RELAY_SECRET` | Secret | No | Secreto compartido con el relay; requerido si `EMAIL_PROVIDER=relay`. |
| `PASSWORD_ITERATIONS` | Var | No | Iteraciones PBKDF2. Por defecto 100.000. En pruebas se baja a 10.000. |
| `MEMBER_EMAIL_DOMAIN` | Var | No | Dominio de los correos internos que se generan al crear usuarios desde Equipo. Por defecto `credibas.nic`. |
| `BILLING_WEBHOOK_SECRET` | Secret | No | Secreto HMAC para webhooks de facturación. |
| `LAFISE_API_BASE` | Secret | No | Base de la API del banco. Sin ella, el adaptador LAFISE no cobra. |
| `LAFISE_MERCHANT_ID` | Secret | No | Identificador de comercio (cuenta central de Credibas). |
| `LAFISE_API_KEY` | Secret | No | Clave de la API de LAFISE. |
| `LAFISE_WEBHOOK_SECRET` | Secret | No | Secreto para verificar notificaciones del banco (pendiente de documentación). |

### Configurar secretos en producción

```bash
npx wrangler secret put TURNSTILE_SECRET
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put MAIL_RELAY_URL
npx wrangler secret put MAIL_RELAY_SECRET
npx wrangler secret put BILLING_WEBHOOK_SECRET
```

Para entornos separados:

```bash
npx wrangler secret put TURNSTILE_SECRET --env staging
```

### Notas

- Nunca subas `.dev.vars`, `.env` ni claves al repositorio.
- Las variables no secretas pueden vivir en `wrangler.jsonc` (`vars`).
- Si cambias `APP_URL`, actualiza también el dominio del sitio y la configuración de Turnstile.
- `PASSWORD_ITERATIONS` por debajo de 10.000 se ignora y se usa el valor por defecto.

---

<!-- Fuente original: docs/STAGING.md -->

## Staging aislado

**Regla:** staging nunca comparte D1, R2, Queues ni secretos de producción. Si no hay recursos separados, el preview se pausa.

### 1. Crear recursos

```bash
npx wrangler d1 create credibas-staging
npx wrangler r2 bucket create credibas-files-staging
npx wrangler queues create credibas-jobs-staging
npx wrangler queues create credibas-jobs-staging-dlq
```

Copia `wrangler.staging.jsonc.example` a `wrangler.staging.jsonc` y reemplaza:

- `REPLACE_WITH_STAGING_D1_ID` con el ID de `credibas-staging`.
- `APP_URL` con la URL real del preview/staging.
- La site key de Turnstile de staging.

### 2. Migraciones

```bash
npx wrangler d1 migrations apply credibas-staging --remote --config wrangler.staging.jsonc
```

Nunca ejecutes migraciones de staging contra `credibas-db`.

### 3. Pages preview

En Cloudflare Pages → Settings → Functions → Bindings:

- D1 `DB` → `credibas-staging`.
- R2 `FILES` → `credibas-files-staging`.
- `APP_ENV=staging`.
- `APP_URL=https://credibas.pages.dev`.
- `EMAIL_PROVIDER=console` o relay de staging.
- `PAYMENTS_PROVIDER=manual`.
- Turnstile de prueba o site key de staging.

Pages no tiene Queues/Cron; los jobs se omiten en ese entorno. Las pruebas que dependan de colas/cron se hacen en el Worker de staging.

### 4. Verificación mínima

- `GET /api/public/health` debe devolver `environment: staging`.
- `GET /api/public/plans` debe leer el catálogo de staging.
- Registrar usuario, crear negocio, cliente, préstamo y pago.
- Crear una caja, un movimiento y cerrarla.
- Confirmar que un usuario sin plan Professional no puede abrir `/api/cash/registers`.
- Confirmar que no hay datos de producción en las respuestas.

### 5. Producción

El Worker de producción se despliega solo desde `main` con `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID` configurados en el entorno `production`. Pages preview queda reservado para staging.

---

<!-- Fuente original: docs/DEMO.md -->

## Cuenta de demostración

La organización **Financiera Credibas** sirve para que cualquier visitante explore Credibas
sin crear cuenta. Se abre desde el botón **Ver demo** de la portada.

### Cómo funciona

1. El visitante pulsa **Ver demo**.
2. `POST /api/public/demo` busca la organización con slug `financiera-demo`, elige un
   miembro **sin privilegios de plataforma** y crea una sesión marcada como demo
   (`sessions.is_demo = 1`, 8 horas de vigencia, 10 solicitudes por IP cada 10 minutos).
3. La sesión entra directamente al panel con todos los datos de la demo.

**La demo es de solo lectura.** El middleware `blockDemoWrites` rechaza cualquier
método distinto de `GET`/`HEAD` con el código `demo_read_only`, excepto cerrar sesión,
volver a pedir la demo y las rutas de acceso (`login`, `register`, recuperación de
contraseña y verificación de correo), para que el visitante pueda entrar con su cuenta
real. La restricción se aplica en el servidor, no solo en la interfaz. Además, una
sesión de demo nunca entra al panel de plataforma (`/admin`).

### Cuentas

| Cuenta | Uso |
| --- | --- |
| `demo@credibas.app` / `Demo2026x` | Cuenta de trabajo local. Es administradora de plataforma. |
| `demo.invitado@credibas.app` | Identidad de la demo pública. Sin privilegios de plataforma y sin contraseña útil. |
| `supervisor@credibas.app` | Miembro con rol Supervisor (cartera y cobros). |
| `cobrador@credibas.app` / `Cobrador2026x` | Miembro con rol Cobrador (abre su caja, registra cobros y la cierra; el propietario confirma el arqueo). |

### Datos que incluye

- **12 clientes** con identificación, teléfono, dirección, referencias y notas.
- **12 préstamos** con estados `active`, `settled` y `defaulted`, en cuatro frecuencias
  (semanal, quincenal, mensual) y dos métodos de interés (plano y saldo insoluto).
- **120 cuotas** con estados `pending`, `partial`, `paid` y `overdue`, incluida mora.
- **Pagos** con su distribución entre capital e interés, y **movimientos de caja**
  enlazados a cada cobro, más dos gastos.
- **Dos cajas**: una cerrada y una abierta.
- **Gestión de cobro**: tres carteras asignadas y seis gestiones (llamadas, visitas,
  mensajes y promesas de pago).
- **Notificaciones** de recordatorio, mora, asignación y pago.
- **Facturación**: tres facturas pagadas del plan Professional con sus pagos.

### Regenerar los datos

El SQL se genera, no se edita a mano:

```bash
npm run db:seed:build   # regenera seeds/demo.sql
npm run db:seed:demo    # aplica en la base local
```

El generador ([scripts/generate-demo-seed.mjs](../scripts/generate-demo-seed.mjs))
calcula los calendarios y valida que la suma de cuotas coincida con el total del
préstamo. Las fechas se emiten relativas a `date('now')`, así que la demo siempre
queda al día. El seed borra y reconstruye **solo** los datos de la organización de
demostración.

### Publicar la demo

```bash
npm run db:migrate:remote       # primero el esquema
npm run db:seed:demo:remote     # luego la organización y sus datos
```

Sin este paso, `POST /api/public/demo` responde `404 demo_unavailable`: la
organización `financiera-demo` no existe en la base remota y el botón **Ver demo**
falla en producción. El seed es idempotente para organización y usuarios y
reconstruye solo los datos de la demo.

### Pendiente

- El panel de plataforma cuenta la suscripción de la demo como ingreso real. Si la
  demo se publica en producción, conviene excluirla de las métricas de facturación.
- Cuando exista tokenización de tarjetas (ver [PAGOS-LAFISE.md](./PAGOS-LAFISE.md)),
  la demo podrá mostrar un método de pago de ejemplo.

---

<!-- Fuente original: docs/EMAIL-RELAY.md -->

## Relay de correo con Gmail (sin dominio propio)

Credibas envía los códigos de verificación por un **relay HTTP propio** alojado en Google Apps Script, que envía desde una cuenta de Gmail. No requiere dominio propio, SMTP, contraseña de aplicación ni proveedor externo.

```
Worker (Credibas) ──POST (URL + secreto)──▶ Relay (Apps Script) ──▶ Gmail ──▶ Usuario
```

Variables que usa el Worker (solo en el servidor):

| Variable | Valor |
| --- | --- |
| `MAIL_RELAY_URL` | URL `/exec` que entrega Google al implementar el script. |
| `MAIL_RELAY_SECRET` | Cadena aleatoria de 32+ caracteres compartida con el script. |

### 1. Crear el relay en Apps Script

1. Entra a <https://script.google.com> con la cuenta de Gmail que enviará los correos.
2. Crea un proyecto nuevo.
3. Reemplaza el contenido de `Code.gs` con el código de abajo.
4. Genera un secreto (ver sección 2) y pégalo en `SECRET`.
5. **Implementar → Nueva implementación → Aplicación web**:
   - Ejecutar como: **Yo**.
   - Quién tiene acceso: **Cualquier persona** (la protección real es el secreto).
6. Autoriza los permisos (app no verificada: *Configuración avanzada* → *Ir a … (no seguro)* → *Permitir*).
7. Copia la URL que termina en `/exec`.

```js
const SECRET = 'CAMBIA_ESTE_VALOR_POR_UN_SECRETO_LARGO_Y_ALEATORIO'
const DEFAULT_FROM_NAME = 'tellezsoftware'

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return respond({ ok: false, error: 'missing_body' })
    }

    const data = JSON.parse(e.postData.contents)
    if (typeof data.secret !== 'string' || data.secret !== SECRET) {
      return respond({ ok: false, error: 'forbidden' })
    }

    const to = String(data.to || '').trim()
    const subject = String(data.subject || '').trim()
    const html = String(data.html || '')
    const text = String(data.text || '')
    const fromName = String(data.fromName || DEFAULT_FROM_NAME).slice(0, 80)

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return respond({ ok: false, error: 'invalid_to' })
    if (!subject || subject.length > 180) return respond({ ok: false, error: 'invalid_subject' })
    if (!html || html.length > 100000 || text.length > 50000) return respond({ ok: false, error: 'invalid_body' })

    MailApp.sendEmail({ to, subject, htmlBody: html, body: text, name: fromName })
    return respond({ ok: true })
  } catch (error) {
    // Nunca registrar el contenido del correo ni el código de verificación.
    console.error(error)
    return respond({ ok: false, error: 'send_failed' })
  }
}

function respond(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON)
}
```

Notas:

- `MailApp` envía siempre desde la cuenta que ejecuta el script; `name` solo cambia el nombre visible.
- Cada cambio en el código exige **Implementar → Gestionar implementaciones → editar → Nueva versión**.
- Alternativa más segura: guardar el secreto en *Configuración del proyecto → Propiedades de la secuencia de comandos* y leerlo con `PropertiesService.getScriptProperties().getProperty('SECRET')`.

### 2. Generar el secreto

```powershell
$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
($bytes | ForEach-Object { $_.ToString('x2') }) -join ''
```

Copia el resultado en `SECRET` (Apps Script) y en `MAIL_RELAY_SECRET` (Credibas). Deben ser idénticos.

### 3. Configurar Credibas

Desarrollo (`.dev.vars`, ignorado por git):

```ini
EMAIL_PROVIDER=relay
MAIL_RELAY_URL=https://script.google.com/macros/s/XXXX/exec
MAIL_RELAY_SECRET=el-mismo-secreto-del-script
```

Producción:

```bash
npx wrangler secret put MAIL_RELAY_URL
npx wrangler secret put MAIL_RELAY_SECRET
# EMAIL_PROVIDER se define en wrangler.jsonc (vars)
```

### 4. Probar el relay

```powershell
$body = @{
  secret  = 'EL_MISMO_SECRETO_DEL_SCRIPT'
  to      = 'destino@ejemplo.com'
  subject = 'Prueba de verificación'
  text    = 'Este es un correo de prueba.'
  html    = '<p>Este es un correo de prueba.</p>'
} | ConvertTo-Json

Invoke-RestMethod -Method Post -Uri 'https://script.google.com/macros/s/XXXX/exec' -Body $body -ContentType 'application/json'
```

Respuesta esperada: `ok = True`. El correo queda en *Enviados* de la cuenta de Gmail.

Con curl (usar `curl.exe` en PowerShell y seguir redirecciones):

```bash
curl -L -H "Content-Type: application/json" -d '{"secret":"...","to":"destino@ejemplo.com","subject":"Prueba","text":"Hola","html":"<p>Hola</p>"}' "$MAIL_RELAY_URL"
```

### 5. Flujo de verificación implementado

- Código de 6 dígitos generado con CSPRNG (`crypto.getRandomValues`).
- Solo se guarda `SHA-256(userId:código)` en `email_verification_codes`.
- Vigencia: 10 minutos. Cooldown de reenvío: 60 segundos. Máximo 5 envíos por hora.
- Máximo 5 intentos por código; al agotarse se invalida.
- Comparación en tiempo constante. El código nunca se registra en logs ni se devuelve al cliente.
- Si el relay falla, el registro no se bloquea: el usuario puede pedir un reenvío.

### 6. Problemas comunes

| Síntoma | Causa probable | Solución |
| --- | --- | --- |
| `{"ok":false,"error":"forbidden"}` | El secreto del script y el del Worker no coinciden | Revisar ambos valores y volver a implementar |
| Respuesta HTML o `302` | El cliente no sigue redirecciones | Usar `fetch` o `curl -L` |
| `Script function not found: doPost` | El archivo no tiene `doPost` o se publicó otra versión | Revisar el código y crear una nueva implementación |
| `{"ok":false,"error":"send_failed"}` | Cuota, dirección inválida o error interno | Revisar *Ejecuciones* en Apps Script (sin datos sensibles) |
| `Service invoked too many times: email` | Cuota diaria agotada | Esperar 24 h o cambiar de canal |
| El correo llega a spam | Falta texto plano o asunto genérico | Enviar HTML y texto (ya implementado), sin imágenes externas |
| Cambios sin efecto | Se editó el código sin crear nueva versión | Implementar → Gestionar implementaciones → Nueva versión |

### 7. Límites de Gmail y Apps Script

| Límite | Gmail normal | Google Workspace |
| --- | --- | --- |
| Destinatarios por día | ~100 | ~1.500 |
| Tiempo por ejecución | 6 minutos | 6 minutos |

Suficiente para códigos de verificación, no para correo masivo. Si necesitas más volumen o dominio propio, cambia solo el canal (`resend` o `cloudflare`) manteniendo el mismo flujo de códigos.

---

<!-- Fuente original: docs/PAGOS-LAFISE.md -->

## Pagos recurrentes con LAFISE

> **Etapa 1** del brief de integración: análisis de la arquitectura existente y propuesta técnica.
> Fecha: 2026-11-28 · Estado: propuesta aprobable, **sin código nuevo todavía**.

### 0. Veredicto en tres líneas

1. Credibas **ya tiene la mayor parte del brief**: planes, precios, periodicidad, vigencia, tolerancia, facturas, pagos, idempotencia, webhook firmado, cola y cron. No hace falta un sistema paralelo.
2. LAFISE **no publica documentación de API**: `api.lafise.com` existe pero responde `403`, no hay portal de desarrolladores y no hay ninguna integración pública verificable. La **Etapa 4 (adaptador definitivo) está bloqueada** hasta que el banco entregue contrato y credenciales.
3. Lo que sí se puede construir ya, sin depender del banco, es el **motor de cobro recurrente** (método de pago tokenizado, intentos, reintentos, conciliación y avisos) detrás de una interfaz de proveedor intercambiable.

### 1. Verificación de la documentación de LAFISE (2026-11-28)

| Requisito del brief | Estado | Evidencia |
| --- | --- | --- |
| Portal / API pública de pagos | ❌ No localizado | `https://developers.lafise.com` → el host no existe |
| API de cobros | ⚠️ Host existe, acceso cerrado | `https://api.lafise.com` → HTTP `403` |
| Documentación de tokenización | ❌ No verificada | sin documentación pública |
| Cobros recurrentes | ❌ No verificado | — |
| Compatibilidad con NIO | ❌ No verificada | — |
| Webhooks | ❌ No verificado | — |
| Ambiente Sandbox | ❌ No verificado | — |
| Requisitos de afiliación y costos | ❌ No publicados | `www.lafise.com` no tiene sección de comercios ni de pagos |
| Sitio de Nicaragua | ⚠️ Inaccesible desde este entorno | `https://www.lafise.com.ni` → conexión rechazada / DNS |
| Integraciones públicas de referencia | ❌ Ninguna | GitHub: un solo archivo menciona `api.lafise.com` y es una plantilla con marcadores («solo reemplaza los endpoints y credenciales») |

**Conclusión:** no se puede escribir el adaptador real sin inventar endpoints, y el brief lo prohíbe expresamente. Se implementa la interfaz y un adaptador `lafise` que falla de forma explícita y segura mientras no existan credenciales.

### 2. Arquitectura actual (lo que ya existe)

#### 2.1 Datos relevantes

| Tabla | Para qué sirve hoy |
| --- | --- |
| `plans`, `plan_limits` | Precio mensual/anual, moneda, días de prueba, días de tolerancia y límites por plan |
| `subscriptions` | Una por organización: plan, ciclo, período vigente, `grace_ends_at`, `cancel_at_period_end` |
| `invoices` | Factura por período (`draft`, `open`, `paid`, `overdue`, `void`) |
| `billing_payments` | Pago con `provider` + `provider_ref` **único** (idempotencia) y comprobante en R2 para transferencias |
| `subscription_requests` | Solicitud de plan del prestamista aprobada o rechazada por el administrador |
| `subscription_modules`, `subscription_addons`, `subscription_change_history` | Configuración efectiva por organización y su bitácora |
| `modules`, `plan_modules`, `addons`, `plan_addons` | Catálogo de módulos, dependencias y complementos |
| `subscription_events`, `audit_logs` | Historial de cambios y auditoría |
| `notifications` | Bandeja interna y correo (`in_app`, `email`) |
| `settings` | Configuración por organización **o global** (`org_id` nulo) |
| `exchange_rates` | Tipo de cambio con fecha de vigencia |

#### 2.2 Rutas existentes

- Prestamista: `GET /api/subscriptions/current`, `/invoices`, `/billing-payments`, `/plans`, `/catalog`, `/requests`; `POST /quote`, `/request`, `/advance-payment`, `/start-free`, `/cancel`, `/resume`.
- Administrador (`requireAuth` + `requirePlatformAdmin`): planes, catálogo, `subscription-config` (ver, previsualizar, aplicar), `subscription-requests` (aprobar/rechazar), `billing-payments` (listar pagos por verificar, confirmar y extender el período), `invoice`.
- Webhook: `POST /api/webhooks/billing/:provider` con firma HMAC-SHA256 en `x-credibas-signature`.

#### 2.3 Automatización

- Cron `*/15 * * * *`: `refreshExpiredSubscriptions` (pasa a `expired` cuando vence `grace_ends_at`) y recálculo de cuotas vencidas.
- Cron `0 13 * * *`: encola mantenimiento, recordatorios, resumen de mora, limpieza y `billing.expire-subscriptions`.
- Cola `JOBS` con reintento automático a 60 s cuando un job falla.

#### 2.4 Seguridad ya presente

- Webhook firmado con `BILLING_WEBHOOK_SECRET`; un mismo `provider_ref` **nunca** se procesa dos veces.
- Rutas administrativas con `requirePlatformAdmin`; facturación con `billing.read` / `billing.manage` (solo el rol `owner` tiene `billing.manage`).
- Todas las consultas de facturación filtran por `org_id`.
- Auditoría y eventos de suscripción en cada cambio sensible.

### 3. Qué del brief ya está resuelto (no duplicar)

| Brief | Cómo se cumple hoy | Estado |
| --- | --- | --- |
| Registrar planes, precios y periodicidad | `plans` + `plan_limits`, editables en `/admin/planes` | ✅ |
| Asignar plan a cada prestamista | `subscriptions` + `/admin/organizations/:id/subscription-config` | ✅ |
| Fecha de vencimiento | `current_period_end` y `grace_ends_at` | ✅ |
| Estados activa / pendiente / vencida / cancelada | `trialing`, `active`, `past_due`, `canceled`, `expired` + solicitudes `pending` | ✅ (mapeo distinto, ver §4) |
| Aplicar las funcionalidades del plan | `modules` → `plan_modules` → `subscription_modules` + límites efectivos | ✅ |
| Historial de pagos | `invoices` + `billing_payments` + `/api/subscriptions/invoices` | ✅ |
| No suspender al primer fallo | `grace_days` por plan y `grace_ends_at` | ✅ |
| Evitar cobros duplicados | índice único `(provider, provider_ref)` | ✅ |
| Cobrar automáticamente con tarjeta | no existe método de pago ni cobro | ❌ (§5) |
| Notificar pagos aprobados y rechazados | canal `notifications` + job `email.send`, sin avisos de cobro | ⚠️ |

### 4. Correcciones al brief (información desalineada)

| El brief dice | En Credibas |
| --- | --- |
| «Plan Básico / Profesional / Empresarial» | Los planes reales son **Gratis, Starter, Professional y Business**, definidos en base de datos y editables desde `/admin/planes`. Los del brief son un ejemplo conceptual. |
| «Registrar planes, precios y periodicidad» | Ya existe; no se crea nada nuevo. |
| «Suscripciones pendientes» | No se añade un estado `pending` a `subscriptions`: la solicitud vive en `subscription_requests` y la deuda en `invoices.status = 'open'`. |
| «Activar o actualizar las funcionalidades permitidas» | No hay indicadores por funcionalidad: se usan **módulos + límites**. Añadir indicadores duplicaría el control de acceso. |
| «Configurar la conexión bancaria» desde la interfaz | Las credenciales **no** se guardan en base de datos: son *secrets* del Worker. La interfaz solo muestra estado y datos no sensibles. |
| «El prestamista registra su tarjeta en el formulario de LAFISE» | Correcto y obligatorio, pero depende de que LAFISE ofrezca ese formulario y la tokenización (no verificado). Mientras tanto **Credibas no pide ningún dato de tarjeta**. |
| «Ambiente Sandbox» | No verificado; no se asume su existencia. |
| «Una sola cuenta de adquirencia» | Coincide con el modelo actual: el banco ve un solo comercio; el multi-inquilino se resuelve en nuestra base de datos con `org_id`. |

### 5. Brechas reales

1. No existe **método de pago** guardado (hoy solo hay comprobantes de transferencia en R2).
2. No hay **intentos de cobro** ni reintentos con espera progresiva.
3. No hay **job de cobro** de suscripciones próximas a vencer.
4. No hay **adaptador de proveedor** ni estado de la integración.
5. El panel administrativo no muestra próximos cobros, intentos fallidos ni conciliación.
6. El prestamista no puede ver ni actualizar su tarjeta (no aplica hasta tener tokenización).
7. `createInvoice` fija el período en 30 días; con planes anuales debe usar el ciclo real.

### 6. Propuesta técnica

#### 6.1 Datos: una tabla nueva y columnas, nada más

```sql
CREATE TABLE payment_methods (
  id                  TEXT PRIMARY KEY,
  org_id              TEXT NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  provider            TEXT NOT NULL,              -- 'lafise'
  provider_token_ref  TEXT NOT NULL,              -- token del banco; nunca el número de tarjeta
  authorization_ref   TEXT,                       -- autorización de cobro recurrente
  brand               TEXT,                       -- visa / mastercard
  last4               TEXT,                       -- últimos cuatro dígitos
  exp_month           INTEGER,
  exp_year            INTEGER,
  holder_name         TEXT,
  status              TEXT NOT NULL CHECK (status IN ('active', 'expired', 'revoked', 'failed')),
  is_default          INTEGER NOT NULL DEFAULT 1 CHECK (is_default IN (0, 1)),
  authorized_at       INTEGER,
  revoked_at          INTEGER,
  created_at          INTEGER NOT NULL,
  updated_at          INTEGER NOT NULL
);
CREATE UNIQUE INDEX ux_payment_methods_token ON payment_methods (provider, provider_token_ref);
CREATE INDEX ix_payment_methods_org ON payment_methods (org_id, status);
```

- `billing_payments` gana `payment_method_id`, `idempotency_key`, `attempt_no`, `error_code`, `error_message`, `next_retry_at` y `request_json`, con índice único `(provider, idempotency_key)`.
- `subscriptions` gana `payment_method_id` (nulo mientras no haya tarjeta).
- Se reutilizan `invoices`, `billing_payments`, `notifications`, `audit_logs`, `settings`, `subscription_events` y `exchange_rates`. **No** se crean tablas de facturación paralelas.

#### 6.2 Adaptador de proveedor

```
src/worker/services/payments/
  types.ts    PaymentProvider: createCardToken, authorizeRecurring,
              revokeAuthorization, charge, getCharge, verifyWebhook
  manual.ts   flujo actual: sin cobro automático, el administrador confirma
  lafise.ts   lanza PaymentProviderUnavailable('lafise_not_configured')
  index.ts    resuelve el proveedor con env.PAYMENTS_PROVIDER
```

Variables previstas como *secrets* del Worker (nunca en el cliente): `LAFISE_API_BASE`, `LAFISE_MERCHANT_ID`, `LAFISE_API_KEY`, `LAFISE_WEBHOOK_SECRET`. Si falta alguna, el adaptador se niega a operar; no hay valores por defecto inventados.

#### 6.3 Flujo de cobro

1. El cron de 15 minutos encola `billing.charge-due`.
2. Selecciona suscripciones `active` o `past_due` con `current_period_end` a tres días o menos, `cancel_at_period_end = 0` y método de pago activo.
3. Crea o reutiliza la factura del período con el `period_start` / `period_end` del ciclo real.
4. Registra el intento con `idempotency_key = sub:{orgId}:{periodStart}:{attemptNo}`.
5. Llama a `provider.charge`. **Nunca** se marca pagado por haber enviado la solicitud: solo con `succeeded` o con webhook verificado.
6. Éxito: `billing_payments.confirmed`, factura pagada, `activateSubscriptionForPeriod`, evento, auditoría y aviso al prestamista.
7. Fallo: `failed` y `next_retry_at` con espera progresiva (1, 3 y 5 días) mientras `now < grace_ends_at`; al agotarse pasa a `past_due` y después a `expired` con el job que ya existe.
8. Webhook del banco: firma verificada e idempotencia; si el intento ya estaba confirmado responde `duplicated: true`.

#### 6.4 Seguridad

- Nunca se guardan número completo de tarjeta ni CVV: solo token, marca, últimos cuatro y vencimiento.
- Credenciales únicamente en *secrets* del Worker; `PAYMENTS_PROVIDER` es solo un nombre público.
- Toda operación sensible ocurre en el servidor; el navegador nunca llama al banco.
- `payment_methods` y `billing_payments` se filtran por `org_id`; el administrador ve todo, el prestamista solo lo suyo.
- Se guarda el consentimiento (`authorization_ref`, `authorized_at`) y se audita cada alta, cambio o baja de tarjeta.

#### 6.5 API y interfaz

| Ámbito | Ruta nueva |
| --- | --- |
| Prestamista | `GET` y `POST /api/subscriptions/payment-method`, `DELETE /api/subscriptions/payment-method/:id`, `GET /api/subscriptions/upcoming` |
| Administrador | `GET /api/admin/billing/status`, `GET /api/admin/billing/attempts`, `POST /api/admin/billing/attempts/:id/retry` |

Pantallas: `/app/suscripcion` (método de pago, próximo cobro, historial) y `/admin/pagos` (estado de la integración, próximos cobros, intentos fallidos, conciliación).

### 7. Etapas

| Etapa del brief | Estado |
| --- | --- |
| 1. Análisis y propuesta | ✅ este documento |
| 2. Base de datos y servicios | ✅ `0007_billing_engine.sql`, adaptador de pagos y repositorios |
| 3. Suscripciones y cobros | ✅ job `billing.charge-due`, reintentos y avisos (adaptador `manual` activo) |
| 4. Integración LAFISE | 🚫 bloqueada: sin contrato ni documentación del banco |
| 5. Pruebas | ✅ 7 pruebas del motor (aprobado, rechazado, duplicado, gratuito, vencimiento) |
| 6. Documentación y entrega | ✅ este documento, [ENVIRONMENT.md](./ENVIRONMENT.md) y [SUBSCRIPTIONS.md](./SUBSCRIPTIONS.md) |

### 8. Decisiones pendientes

| # | Pregunta | Opciones | Por defecto |
| --- | --- | --- | --- |
| P1 | ¿Existe ya contrato o credenciales de comercio con LAFISE? | A) Sí, con API · B) Sí, pero sin API · C) Nada todavía | C |
| P2 | Moneda de cobro | A) USD, como los planes · B) Córdobas al tipo de cambio · C) Ambas | A |
| P3 | Mientras no haya API, ¿cobro manual o automático? | A) Manual, como hoy · B) Automático con el proveedor | A |

### 9. Riesgos

- Escribir el adaptador a ciegas y rehacerlo: mitigado con interfaz propia y adaptador que falla de forma explícita.
- Comisiones y tipo de cambio pueden hacer que USD 9,90 no sea rentable cobrado en córdobas.
- Si LAFISE solo ofrece pago único sin token, el cobro recurrente exige recordatorio y pago manual; el motor propuesto ya lo soporta.
- Un reintento mal configurado puede cobrar dos veces: se evita con idempotencia por período, `attempt_no` y confirmación por webhook.

### 10. Implementado el 2026-11-28

| Archivo | Qué hace |
| --- | --- |
| `migrations/0007_billing_engine.sql` | `payment_methods`, columnas de intento en `billing_payments`, `subscriptions.payment_method_id` e índices |
| `src/worker/services/payments/` | Contrato `PaymentProvider`, fábrica, adaptador `manual` y adaptador `lafise` que falla explícitamente |
| `src/worker/services/billing-cycle.ts` | Motor: detecta vencimientos, emite factura, cobra, reintenta y notifica |
| `src/worker/repositories/payment-methods.ts` | Alta, listado seguro (sin token), revocación |
| `src/worker/repositories/billing-attempts.ts` | Intentos idempotentes, resultado, reintento manual |
| `src/worker/jobs/handlers.ts` | Job `billing.charge-due` encolado desde el cron de 15 minutos |
| `src/worker/routes/subscriptions.ts` | `GET /upcoming`, `GET /payment-method`, `DELETE /payment-method/:id` |
| `src/worker/routes/admin.ts` | `GET /billing/status`, `/billing/attempts`, `/billing/upcoming`, `POST /billing/attempts/:id/retry` |
| `src/client/modules/subscriptions/SubscriptionPage.tsx` | Próximo cobro y método de pago |
| `src/client/modules/admin/AdminPaymentsPage.tsx` | Panel `/admin/pagos`: integración, próximos cobros e intentos |
| `tests/worker/billing-cycle.test.ts` | 7 pruebas del motor |

Comportamiento actual con `PAYMENTS_PROVIDER=manual`: a tres días del vencimiento se emite la factura del período y se avisa al propietario; **no se cobra**. El cobro automático se activa el día que existan credenciales y el adaptador LAFISE implementado.

### 11. Referencias

- [SUBSCRIPTIONS.md](./SUBSCRIPTIONS.md) — tablas, planes y flujo actual.
- [PLANES-Y-MODULOS.md](./PLANES-Y-MODULOS.md) — planes, módulos, complementos y límites.
- [SUSCRIPCIONES-MODULARES-DIAGNOSTICO.md](./SUSCRIPCIONES-MODULARES-DIAGNOSTICO.md) — arquitectura modular por etapas.
- [SECURITY.md](./SECURITY.md) — controles de seguridad del proyecto.
- [ENVIRONMENT.md](./ENVIRONMENT.md) — variables y secretos.

---

<!-- Fuente original: PRODUCTION_READINESS.md -->

## Auditoría de preparación para producción — Credibas

**Fecha:** 2026-12-09  
**Rama auditada:** `preview` (commit `ef23267`)  
**Repositorio:** `EdgardSk8/Credibas`  
**Alcance:** frontend, Worker/API, D1, R2, Queues, cron, autenticación, multi-tenancy, operaciones financieras, suscripciones, despliegue, observabilidad, legal y pruebas.  
**Referencias:** Production Readiness Checklist, OWASP ASVS 5.0, OWASP Cheat Sheet Series, OWASP Multi-Tenant Security Cheat Sheet y Lighthouse.

> **No se modificó código de aplicación durante la auditoría original.** Solo se creó este informe. La sección 11 registra la remediación P0 posterior. El árbol de trabajo ya tenía cambios de UI sin commit antes de la auditoría (`Field.tsx`, `Modal.tsx`, `DashboardPage.tsx`, `PaymentModal.tsx`, `ReportsPage.tsx`, estilos, `subscriptions.ts` y `PricingLimitsReport.tsx`).

---

### 1. Veredicto

#### **NO GO para lanzamiento comercial con clientes reales.**

Credibas tiene una base técnica considerable: 47 pruebas pasan, typecheck/lint/build pasan, no hay vulnerabilidades en dependencias de producción y Lighthouse obtiene 93–99 en rendimiento y 100 en SEO. Sin embargo, hay bloqueadores que impiden operar con dinero y datos reales:

1. **El despliegue de producción está roto:** el Worker declarado en `APP_URL` devuelve 404 y el workflow de despliegue falla antes de desplegar.
2. **El sitio público `credibas.pages.dev` usa la D1 de producción** y responde con `environment: production`; no existe un entorno de staging aislado.
3. **Los reportes financieros son inconsistentes:** los recargos por mora no se incluyen en el saldo pendiente de varios reportes, el “capital recuperado” incluye pagos revertidos y varios reportes mezclan NIO/USD y usan UTC en lugar de la zona horaria del negocio.
4. **Las operaciones financieras no son idempotentes ni totalmente atómicas:** pagos, movimientos de caja, reamortizaciones y cobros recurrentes pueden quedar en estados inconsistentes ante reintentos o concurrencia.
5. **Los planes no bloquean módulos:** un plan Starter puede usar Caja y Cobranza, y se anuncian “Sucursales” y “Roles personalizados” que no están implementados.
6. **Faltan controles de lanzamiento:** revisión legal, restauración de backups probada, 2FA, pentest, alertas y runbook de incidentes.

**GO condicionado únicamente para un piloto interno controlado**, sin clientes reales ni cobros reales, después de cerrar los P0 indicados abajo.

---

### 2. Resultados automatizados y evidencia de ejecución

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

#### 2.1 Causa del fallo de despliegue

El job `136924144235` falla en el paso `Migraciones D1` con:

> `In a non-interactive environment, it's necessary to set a CLOUDFLARE_API_TOKEN environment variable for wrangler to work.`

El workflow pasa `${{ secrets.CLOUDFLARE_API_TOKEN }}` a `cloudflare/wrangler-action@v3`, pero el valor no está configurado en el entorno `production`. Por eso las migraciones no se aplican y el paso de despliegue nunca se ejecuta.

---

### 3. Estado real de los entornos públicos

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

#### 3.1 Contradicción de entorno

`docs/DEPLOYMENT.md` §8.1 afirma que el proyecto Pages de pruebas usa **D1 `credibas-db` (la base de producción)** y R2 `credibas-files`. El health público de Pages responde `environment: production`. Por tanto:

- No hay separación entre “sitio de pruebas” y producción.
- Cualquier prueba manual contra Pages puede leer o modificar datos reales.
- El origen canónico (`SITE_URL` por defecto y `robots.txt`) apunta a Pages, mientras `APP_URL` apunta al Worker roto.

---

### 4. Hallazgos críticos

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

### 5. Checklist de preparación para producción

**Leyenda:** `Aprobado` = verificado con evidencia; `Fallido` = deficiencia verificada; `Pendiente` = no implementado o no verificable; `N/A` = no aplica.

#### 5.1 Arquitectura y multi-tenancy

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

#### 5.2 Autenticación y sesiones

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

#### 5.3 CSRF, API, validación y web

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

#### 5.4 Operaciones financieras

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

#### 5.5 Base de datos, migraciones y backups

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

#### 5.6 Suscripciones, planes y límites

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

#### 5.7 Despliegue, infraestructura y operaciones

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

#### 5.8 Frontend, SEO y accesibilidad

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

#### 5.9 Legal, privacidad y cumplimiento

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

#### 5.10 Pruebas, calidad y dependencias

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

### 6. Diagnóstico final

#### 6.1 ¿Está Credibas lista para recibir clientes reales?

**No.** La aplicación tiene una arquitectura razonable y buenos controles base, pero no cumple los requisitos mínimos para operar un SaaS financiero con datos y dinero reales:

- **Producción no está disponible:** el Worker declarado devuelve 404 y el deploy falla.
- **No hay separación de entornos:** Pages público usa la D1 de producción.
- **Los números pueden ser incorrectos:** mora excluida del saldo, capital recuperado con reversiones, monedas mezcladas y fechas UTC.
- **Puede haber duplicados o descuadres:** pagos, caja y billing no son idempotentes/atómicos.
- **Se cobra por funciones no implementadas:** Sucursales, roles personalizados y módulos no bloqueados.
- **Faltan requisitos de lanzamiento:** legal, backups probados, 2FA, pentest, alertas y runbook.

#### 6.2 ¿Qué sí está listo?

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

#### 6.3 Condición para un piloto interno

Se puede hacer un piloto interno **sin datos reales ni cobros reales** si se cierran primero:

1. F-01 (deploy/URL) y F-02 (staging aislado).
2. F-03/F-04 (reportes y atomicidad/idempotencia) o se limita el piloto a un conjunto pequeño con reconciliación manual.
3. F-05 (retirar o bloquear funciones no implementadas).
4. F-07 (source maps) y F-08/F-09 (legal/backups) al menos con riesgo aceptado por escrito.

---

### 7. Plan de remediación recomendado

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

### 8. Criterios de salida para declarar “GO”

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

### 9. Limitaciones de esta auditoría

- No se ejecutó un pentest ni un análisis DAST/SAST formal.
- No se ejecutaron pruebas de carga ni de concurrencia real contra D1.
- No se probó una restauración de backup.
- No se accedió a secretos de producción ni se modificaron datos reales.
- No se revisó línea por línea el 100% de los repositorios; se priorizaron rutas y repositorios financieros, auth, multi-tenancy y despliegue.
- Lighthouse es móvil y depende de red/CDN; los valores pueden variar.
- `npm audit` de desarrollo no implica vulnerabilidad de runtime, pero afecta la cadena de build.
- Los estados “Pendiente” reflejan ausencia de evidencia o de implementación, no una suposición de que funcionan.

---

### 10. Anexo: comandos y comprobaciones ejecutadas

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

### 11. Estado de remediación P0 (post-auditoría)

Esta sección es un avance de remediación, no una nueva certificación. La auditoría base sigue siendo el punto de partida.

#### Cerrado en código/configuración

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

#### Pendiente y externo

- Configurar `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID`; desplegar el Worker y verificar `/` + `/api/public/health`.
- Crear D1/R2/Queues de staging y cambiar los bindings de Pages; los docs ya lo exigen, pero la infraestructura no se creó desde este entorno.
- Reemplazar la URL rota `credibas.osais1000.workers.dev` cuando el deploy esté verde.
- Los source maps seguirán públicos en `credibas.pages.dev` hasta que se despliegue el nuevo build.
- Legal/DPA, backup restore, 2FA, pentest, alertas/runbook y proveedor de pagos real.
- ~~Pendientes P1/P2 no incluidas en esta tanda: enforcement completo de suscripción en todas las escrituras, límites de exportaciones/historial, N+1 de clientes, accesibilidad y ErrorBoundary.~~ Cerradas en la sección 14.

#### Tiempo estimado para reauditar

- Revisión focalizada de P0: **1.5–2.5 horas**.
- Revisión P0 + P1: **3–4 horas**.
- Revisión completa para GO con staging, backups y evidencia externa: **4–6 horas** más el tiempo de terceros.

---

### 12. Continuación mañana

#### 12.1 Antes de tocar producción

- [ ] No pegar secretos en el chat. Configurarlos en GitHub/Cloudflare.
- [ ] En GitHub → Settings → Environments → `production`, crear `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID`.
- [ ] El token debe permitir Workers Scripts, D1, R2 y Queues sobre la cuenta correcta.
- [ ] Definir la variable `APP_URL=https://credibas.osais1000.workers.dev` en el entorno `production` (o el dominio final).
- [ ] Confirmar que el environment tenga protección/approval si se desea revisar antes de desplegar.

#### 12.2 Crear staging aislado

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

#### 12.3 Deploy y verificación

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

#### 12.4 Pendientes que no cierran el deploy

- Enforcement de suscripción expirada en **todas** las escrituras (PATCH/DELETE/documentos/configuración/invitaciones).
- Límites de `exports_per_month` y `history_days`.
- N+1 de clientes/listados y exportación masiva.
- Accesibilidad: contraste y orden de encabezados.
- ErrorBoundary global.
- `security.txt`.
- 2FA, legal/DPA, restore de backups, alertas/runbook y pentest.
- Proveedor de pagos real (LAFISE sigue bloqueado por documentación/credenciales).
- Revisión línea por línea de repositorios no auditados.

#### 12.5 Reauditoría

- Enfocada en P0, una vez configurados secrets/staging: **1.5–2.5 horas**.
- P0 + P1: **3–4 horas**.
- GO completo con evidencia externa: **4–6 horas** más tiempos de terceros.

---

### 13. Referencias

- Production Readiness Checklist: https://github.com/MarinJursic/production-readiness-checklist
- OWASP ASVS 5.0: https://github.com/OWASP/ASVS
- OWASP Cheat Sheet Series: https://cheatsheetseries.owasp.org/
- OWASP Multi-Tenant Security Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html
- Lighthouse: https://github.com/GoogleChrome/lighthouse
- Documentación interna: `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/DEPLOYMENT.md`, `docs/DATABASE.md`, `docs/ENVIRONMENT.md`, `docs/PAGOS-LAFISE.md`.

---

### 14. Cierre de pendientes de la sección 12.4 (2026-12-09)

Esta tanda cierra los pendientes de código de la sección 12.4. No sustituye la reauditoría ni la evidencia externa de backups, legal, 2FA o pentest.

#### Cerrado en esta tanda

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

#### Verificación ejecutada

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

#### Pendiente que sigue siendo externo

- Configurar `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID`, desplegar y aplicar la migración `0011`.
- Staging aislado (D1/R2/Queues) y cambio de bindings de Pages.
- Legal/DPA, restore de backups con RTO/RPO, 2FA, alertas/runbook, pentest y proveedor de pagos real.
- CSP estricta de estilos (`style-src` sin `'unsafe-inline'`): requiere migrar los estilos en línea a clases, fuera del alcance de esta tanda.
- Límite de intentos de pago (`rate limit`) por préstamo si el proveedor real lo exige.

#### Producción verificada (2026-12-09, tarde)

- **Causa del 500 en login**: la D1 de producción solo tenía aplicadas las migraciones 0001–0003; el código desplegado insertaba `sessions.is_demo` (0008). Se capturó con `wrangler pages deployment tail`.
- **Migraciones aplicadas** a `credibas-db` (remoto): 0004–0011. Antes se verificó que no hubiera cajas abiertas duplicadas ni facturas duplicadas por período. Bookmark de restauración previo: `00000048-00000002-0000513c-91e8a0f8e71753482ebd61446abcb82c`.
- **Deploy del commit `61d0074`** en Pages (producción). Verificado en `credibas.pages.dev`:
  - `/` y páginas públicas 200; copy de 14 días; sin 401 en consola (`/api/auth/me` → `200 {"user":null}`).
  - `/app`, `/admin` y `/app/*` → `X-Robots-Tag: noindex, nofollow`.
  - `/.well-known/security.txt` → `200 text/plain` con contacto y expiración.
  - `/api/public/health` → `200`, `Permissions-Policy` con `payment=()`, `Cache-Control: no-store`.
  - Registro, creación de negocio y recorrido de los módulos activos del plan de prueba sin errores de consola.
- **Sigue pendiente**: el Worker `credibas.osais1000.workers.dev` (deploy.yml) continúa sin publicar y `APP_URL` sigue apuntando a esa URL; el sitio operativo es Pages.
