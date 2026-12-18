# AGENTS.md — CrediBas (protocolo de trabajo eficiente en contexto)

Aplica a todo el repositorio `CrediBas` (React 19 + Vite + Cloudflare Worker/Hono + D1 + R2 + Queues).
Antes de crear, modificar o publicar algo dentro de `Proyectos/`, respeta además `../REGLAS-BASICAS-OBLIGATORIAS.md` y `../DISENO-COMPARATIVO.md`.

## Eficiencia de contexto (obligatorio)

- **Leer solo lo necesario:** abre el archivo/región exacta que responde la pregunta; no cargues archivos completos si basta un fragmento (`view_range`/`grep`).
- **No repetir lecturas ni búsquedas:** reutiliza lo ya leído en la sesión; si un archivo cambió, relee solo el rango afectado.
- **Excluir ruido:** nunca leas `node_modules/`, `dist/`, `.wrangler/`, `*.lock`, `package-lock.json` (salvo dependencias) ni artefactos generados.
- **Trabajar módulo por módulo:** termina un módulo (código + test + doc) antes de pasar al siguiente; evita exploraciones globales innecesarias.
- **Evitar comandos redundantes:** no repitas `typecheck`/`lint`/`test` sin cambios; usa la prueba más pequeña que cubra el cambio (`npx vitest run tests/worker/archivo.test.ts`) y solo escala a la suite completa (`npm test`) cuando corresponda.
- **Guardar avances:** al cerrar una tarea, actualiza el resumen compacto en [docs/PRODUCTO-PLANES-Y-DISENO.md](./docs/PRODUCTO-PLANES-Y-DISENO.md) (sección de progreso: hecho / pendiente / siguiente paso / comandos).
- **Rutas compartidas:** evita duplicar lógica en frontend y backend; reutiliza `src/shared/` (finanzas, validación, RBAC, tipos).
- **No inventar:** no inventes reglas financieras, endpoints ni configuraciones; cita archivo/función y verifica en código.

## Calidad y pruebas (no negociable)

- Nunca omitas pruebas financieras ni validaciones importantes (`tests/unit/finance.test.ts`, `financial-integrity`, `isolation-payments`, `cash-*`, `org-preferences`).
- Validación mínima tras cambios de código: `npm run typecheck`, `npm run lint` y el test dirigido; suite completa (`npm test`, 85+ pruebas) si tocaste lógica compartida.
- Cambios de UI: mantén los patrones de diseño existentes (`.client-detail-card`, `.kpi-grid`, `.payment-form-grid`, `.client-form--dense`, `.search-select--lg`) y compruébalo en 1320 px y 500 px.
- Todo importe/dinero en centavos enteros con `Decimal.js`; nunca coma flotante persistida.
- Multiempresa: toda consulta por `org_id`; nuevos endpoints con `requireAuth`, `requireOrg`, `requirePermission` y, si aplica, `requireModule`.

## Seguridad y datos

- No exponer secretos (`.dev.vars`, claves de webhook, tokens) ni datos personales reales en docs o commits.
- No ejecutar migraciones, borrados ni cambios de datos productivos sin petición explícita.
- `docs/AUDITORIA-Y-MEJORAS.md` contiene los entregables fechados de auditoría: no editarlos salvo petición expresa; el seguimiento vivo va en `docs/PRODUCTO-PLANES-Y-DISENO.md`.

## Comandos de referencia

```bash
npm run typecheck
npm run lint
npx vitest run tests/worker/org-preferences.test.ts
npm test
```
