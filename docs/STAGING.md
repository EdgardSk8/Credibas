# Staging aislado

**Regla:** staging nunca comparte D1, R2, Queues ni secretos de producción. Si no hay recursos separados, el preview se pausa.

## 1. Crear recursos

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

## 2. Migraciones

```bash
npx wrangler d1 migrations apply credibas-staging --remote --config wrangler.staging.jsonc
```

Nunca ejecutes migraciones de staging contra `credibas-db`.

## 3. Pages preview

En Cloudflare Pages → Settings → Functions → Bindings:

- D1 `DB` → `credibas-staging`.
- R2 `FILES` → `credibas-files-staging`.
- `APP_ENV=staging`.
- `APP_URL=https://credibas.pages.dev`.
- `EMAIL_PROVIDER=console` o relay de staging.
- `PAYMENTS_PROVIDER=manual`.
- Turnstile de prueba o site key de staging.

Pages no tiene Queues/Cron; los jobs se omiten en ese entorno. Las pruebas que dependan de colas/cron se hacen en el Worker de staging.

## 4. Verificación mínima

- `GET /api/public/health` debe devolver `environment: staging`.
- `GET /api/public/plans` debe leer el catálogo de staging.
- Registrar usuario, crear negocio, cliente, préstamo y pago.
- Crear una caja, un movimiento y cerrarla.
- Confirmar que un usuario sin plan Professional no puede abrir `/api/cash/registers`.
- Confirmar que no hay datos de producción en las respuestas.

## 5. Producción

El Worker de producción se despliega solo desde `main` con `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID` configurados en el entorno `production`. Pages preview queda reservado para staging.
