# Credibas

Plataforma SaaS para administrar préstamos, clientes, cuotas, pagos, cobros y caja. Construida para negocios financieros que necesitan control real de su cartera, con aislamiento por organización, auditoría y un motor financiero verificable.

> Estado: **fundación funcional (v0.1.0)**. Website pública, autenticación, multi-tenancy, clientes, préstamos, cuotas, pagos, cobros, caja, reportes, suscripciones y panel de plataforma implementados y probados localmente. La integración con Cloudflare (D1/R2/Queues) está configurada en `wrangler.jsonc`; falta crear los recursos reales y desplegar.

---

## Stack

| Capa | Tecnología |
| --- | --- |
| Frontend | React 19 + TypeScript + Vite 8 (SPA) |
| Estilos | CSS modular por capas (tokens, base, componentes, layout, páginas) |
| Backend | Cloudflare Workers + Hono 4 |
| Base de datos | Cloudflare D1 (SQLite) con migraciones versionadas |
| Archivos | Cloudflare R2 |
| Asíncrono | Cloudflare Queues + Cron Triggers |
| Validación | Zod 4 (esquemas compartidos cliente/servidor) |
| Cálculos | TypeScript propio + `decimal.js` para aritmética decimal |
| Pruebas | Vitest 4 + `@cloudflare/vitest-plugin` (runtime real de Workers) |
| Iconos | Lucide |
| Tipografía | Sora (display) + Manrope (UI), autoalojadas |

## Estructura

```
src/
  client/                 Aplicación React
    app/                  Router y guardas
    components/           ui, layout, brand, marketing, tables
    modules/              auth, public, dashboard, clients, loans, installments,
                          payments, collections, cash, reports, settings,
                          subscriptions, admin
    hooks/ lib/ styles/   Sesión, API, formato y sistema visual
  shared/                 Código compartido cliente + worker
    finance/              Motor financiero puro (fechas, dinero, calendario, mora, pagos)
    rbac.ts               Permisos y plantillas de roles
    validation.ts         Esquemas Zod
    types.ts              Contratos de API
  worker/                 API
    routes/               Módulos REST
    middleware/           Sesión, organización activa, permisos, CSRF, errores
    services/             Autenticación, límites, préstamos, pagos, correo, Turnstile
    repositories/         Acceso a D1 (todas las consultas con org_id)
    jobs/                 Consumidor de cola y Cron
migrations/               0001_core.sql, 0002_seed.sql
tests/                    unit (motor financiero) y worker (integración multi-tenant)
docs/                     Documentación técnica
```

## Inicio rápido

Requisitos: Node 22+, npm 11+.

```bash
npm install
copy .dev.vars.example .dev.vars   # Windows (bash: cp .dev.vars.example .dev.vars)
npm run dev
```

La primera vez, aplica las migraciones a la base local:

```bash
npm run db:migrate:local
```

Abre `http://localhost:5173`. Con el `.dev.vars` de ejemplo (`EMAIL_PROVIDER=console`) el correo se imprime en la consola del servidor, incluido el código de verificación de 6 dígitos. Para enviar correos reales por Gmail configura `EMAIL_PROVIDER=relay` y las variables del relay documentado en [docs/OPERACIONES-Y-DESPLIEGUE.md](docs/OPERACIONES-Y-DESPLIEGUE.md).

### Servidor en la red local (LAN)

En Windows, ejecuta `iniciar-servidor.bat` (doble clic). Levanta Vite en `0.0.0.0:5173`, crea la regla de firewall del puerto si la consola es de administrador y muestra la URL para otros dispositivos, por ejemplo `http://192.168.1.10:5173`. Si el puerto sigue bloqueado, acepta el aviso de firewall de Node.js para redes privadas.

### Scripts

| Script | Propósito |
| --- | --- |
| `npm run dev` | Servidor de desarrollo (Vite + Worker en workerd) |
| `npm run build` | Typecheck + build de cliente y worker |
| `npm run typecheck` | Verificación estricta de TypeScript |
| `npm run lint` | ESLint |
| `npm test` | Pruebas unitarias e integración en el runtime de Workers |
| `npm run preview` | Vista previa del build |
| `npm run deploy` | Build + despliegue a Cloudflare |
| `npm run db:migrate:local` | Aplica migraciones a D1 local |
| `npm run db:migrate:remote` | Aplica migraciones a D1 remoto |
| `npm run db:seed:demo` | Carga datos de demostración (solo local/desarrollo) |
| `npm run db:seed:demo:remote` | Carga la demo en D1 remoto (producción) |

## Documentación

- [Negocio y valoración](docs/NEGOCIO-Y-VALORACION.md)
- [Auditoría y mejoras](docs/AUDITORIA-Y-MEJORAS.md)
- [Arquitectura, datos y seguridad](docs/ARQUITECTURA-Y-DATOS.md)
- [Producto, planes y diseño](docs/PRODUCTO-PLANES-Y-DISENO.md)
- [Operaciones y despliegue](docs/OPERACIONES-Y-DESPLIEGUE.md)
- [Cambios](docs/CHANGELOG.md)

## Decisiones

- El administrador de la cuenta crea usuarios directamente desde **Configuración → Equipo**, sin depender de un correo real.
- Si no se indica correo, se genera `nombre@credibas.nic` (dominio configurable con `MEMBER_EMAIL_DOMAIN`), por ejemplo `edgardtellez@credibas.nic`.
- La contraseña temporal se muestra una sola vez al administrador y nunca se guarda en claro, se envía por correo ni se registra en auditoría.
- El rol asignado nunca puede tener más permisos que el usuario que crea la cuenta.

## Reglas del proyecto

- Todos los importes se calculan y persisten en centavos; las tasas en puntos base.
- Ninguna consulta de negocio puede ejecutarse sin `org_id` resuelto desde la sesión autenticada.
- Los movimientos financieros no se eliminan: se revierten con motivo, responsable y auditoría.
- Los límites de plan viven en la base de datos, no en el código.
- Los comentarios en código siguen [docs/ARQUITECTURA-Y-DATOS.md](docs/ARQUITECTURA-Y-DATOS.md): explican intención, unidad y regla de negocio.
- Los cambios de interfaz reutilizan los contenedores y componentes globales (regla 0.2): `.card-table` para tarjetas con tabla y `FieldHint` para el botón informativo.
- No se incluyen secretos en el repositorio ni datos ficticios en producción.

## Pendiente para producción

Ver [Operaciones y despliegue](docs/OPERACIONES-Y-DESPLIEGUE.md) y [Producto, planes y diseño](docs/PRODUCTO-PLANES-Y-DISENO.md) para el detalle. Resumen:

1. Verificar los recursos reales de Cloudflare y crear D1/R2/Queues **separados** para staging; no reutilizar producción.
2. Configurar secretos (`TURNSTILE_SECRET`, relay/Resend, `BILLING_WEBHOOK_SECRET`) en cada entorno.
3. Integrar un proveedor de pagos compatible con Nicaragua y su webhook firmado.
4. Revisión legal de términos y privacidad, DPA y retención.
5. Probar restore de D1/R2, 2FA, alertas y pentest antes de clientes reales.

