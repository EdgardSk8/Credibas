# Changelog

Todas las fechas en formato ISO (YYYY-MM-DD).

## [Sin publicar] — 2026-12-17

### Agregado

- **Caja y arqueo por cobrador**: cada usuario puede tener su propia caja abierta (`cash_registers` ahora es única por organización y usuario, migración `0016_collector_cash_registers.sql`). Los cobros en efectivo y desembolsos de cada usuario se registran en su caja; el cobrador abre su caja y registra movimientos, mientras que el **arqueo/cierre lo confirma el propietario** (o un administrador/supervisor) al cerrar cualquier caja abierta. En **Caja** quedan solo las cajas abiertas y el arqueo (sin tabla de movimientos); el historial de cajas y sus movimientos vive en una vista aparte, **Historial de cajas** (`/app/caja/historial`), con columnas Cobrador y Cerró. La migración `0017_owner_cash_arqueo.sql` quita `cash.close` al rol Cobrador.

### Cambiado

- **Caja y Reportes con el diseño general (como Clientes)**:
  - **Caja**: barra superior `.toolbar.toolbar--records` con las acciones (Abrir caja / Movimiento manual / Cerrar caja) y el estado vacío en un `.table-wrap`; resumen del turno en `.card` + `.summary-strip--plain--compact` (Saldo en caja, Ingresos, Egresos, Abierta desde); «Movimientos de la caja» e «Historial de cajas» en tarjetas `card card-table` con `.card-header` (título + `FieldHint` + `ColumnSelector`) y `.table-wrap` con `.table` + `Pagination`. Se quitaron `dashboard-grid`/`kpi-grid`, las toolbars dentro de tarjetas y los colores inline (ahora `.text-accent` / `.text-danger`, badges de tabla como el resto); la columna duplicada «Apertura» pasa a «Saldo inicial». El modal de movimiento usa `.field-grid-2`.
  - **Reportes**: barra superior con moneda, rango de fechas y «Exportar cartera»; resumen en `.card` + `.summary-strip` (con `FieldHint` y badge de moneda); tarjetas de análisis en `.cards-grid` (2 columnas, alturas iguales por fila); gráficos con `.bars`, `.bars-labels` y `.legend.legend--row` sin alturas ni márgenes inline; `PricingLimitsReport` pasa de una tarjeta con estilos inline y tablas con borde forzado a tres tarjetas `card-table` (Módulos, Complementos, Límites efectivos) con `.card-header`, `summary-strip` para precios, tablas generales, `Badge` y `.usage-row`/`.progress`.
  - Nuevas reglas generales: `.stack` con `grid-template-columns: minmax(0, 1fr)`, `.cards-grid`, `.legend--row`, `.legend-swatch-accent` / `.legend-swatch-muted`; `.card-table > .field-hint` con margen superior (`--pad-xs`).
- **Planes – comparativa**: en la tabla comparativa la última columna de plan (p. ej. Business) ya no se encoge con `width: 1%`; todas las columnas de planes miden lo mismo (~120px en escritorio) y su contenido queda centrado (`.plan-compare .table th/td:last-child`).
- **Suscripción – Historial de facturación**: las fechas salen de las celdas Factura y Estado y pasan a columnas propias en la tabla general: Factura · Emitida · Monto · Estado · Pagada (guion si aún no se paga). Sin estilos inline (`field-hint` en bloque como subtítulo de celda); la tarjeta baja de ~247px a ~209px.
- **Configuración – logo con mensaje flotante**: el texto «JPG, PNG o WEBP. Se comprime automáticamente antes de guardar.» deja de ser un párrafo visible y pasa a un botón informativo `FieldHint` junto a «Logo del negocio» (`.org-logo-title`), mismo patrón que el resto de ayudas de Configuración.
- **Configuración – Apariencia: 2 temas nuevos y barra lateral opcional**: se añaden los temas «Océano» (azul oscuro, `data-theme="ocean"`) y «Atardecer» (claro cálido, `data-theme="sunset"`) en `base.css`, `useTheme.tsx` y `public/theme-init.js` (se aplican sin parpadeo y se guardan en `credibas-theme-v2`); la tarjeta se reorganiza en «Tema visual» (5 opciones + vista previa) y «Barra lateral». Nueva preferencia de **barra lateral** (`credibas-sidebar-mode`): «Fija en escritorio» (por defecto, como antes) o «Menú hamburguesa», que en escritorio oculta la barra lateral, muestra el botón ☰ en la topbar y la abre como panel superpuesto con fondo (`data-sidebar="hamburger"` en `.app-shell`); en ≤900px se mantiene siempre como menú hamburguesa.
- **Configuración – badge del plan**: el badge «Plan {nombre}» (p. ej. «Plan Personalizado») sale de la barra de pestañas y se coloca en la cabecera de la tarjeta «Datos del negocio» (lado derecho, con salto de línea en pantallas angostas).
- **Configuración – Roles y permisos (rediseño + edición por rol)**:
  - La pestaña deja de usar paneles con estilos inline y pasa al estilo general de los módulos: el resumen del plan usa `.summary-strip` (Estado, Usuarios, Cobradores, Clientes) y una fila `.badge-row` para los módulos incluidos; los roles van en `.roles-grid` con tarjetas `.role-card` compactas.
  - **Plan del negocio compacto**: la descripción de la tarjeta pasa a un botón flotante `FieldHint` junto al título (el texto incluye la nota de plan personalizado del catálogo, ya no hay subtítulo ni párrafo aparte) y los módulos incluidos se muestran como un `.stat--wide` con badges dentro del propio `.summary-strip` (variante `.summary-strip--compact`). La tarjeta baja de ~254px a ~133px de alto en escritorio (fila única de 5 datos) y ~187px en 390px.
  - **Rol y tabla con el formato general**: cada rol es ahora una tarjeta `card card-table` con `.table-wrap` y `<table class="table">` (mismo formato que el resto de tablas: cabecera `.table th`, filas de 32px, bordes y hover) y una fila por módulo (`th` + `td`); los ajustes se limitan a `min-width: 0` y celdas con salto de línea/alineadas a la izquierda. Solo se listan los permisos de módulos incluidos en el plan activo. Los permisos son etiquetas editables estilo badge (`.check-item`, `cursor: pointer`, sin casilla ni check): neutras sin marcar y con el color de acento al activarse. La cabecera de cada rol pone nombre y descripción en la misma línea y dos badges: usuarios con ese rol y permisos activos («N de M»). El cambio es optimista (la caché se actualiza al instante y se revierte si la API falla), así la etiqueta no parpadea; al guardar se conservan los permisos de módulos no incluidos.
- **Configuración – tablas que respetan la pantalla**: «Equipo» y «Auditoría» usan `card-table--fill`, que ocupa el alto disponible de `.app-content` y hace scroll dentro de `.table-wrap` con cabecera fija y paginación siempre visible (como las vistas de listado). Además `.card > .table-wrap` usa `overscroll-behavior: auto` para que la rueda del mouse sobre una tabla sin scroll propio (p. ej. las tarjetas de rol) no bloquee el scroll de la página; antes el `contain` general de `.table-wrap` lo impedía.
- **Configuración – Auditoría legible en tabla general**: el registro pasa de lista a `card card-table` con `.table-wrap` y `<table class="table">` de columnas Acción · Elemento · Realizado por · Fecha, con paginación del servidor de 15 filas. Las claves técnicas se traducen con `src/client/lib/audit.ts` (`auditActionLabel`, `auditEntityLabel`): p. ej. `role.permissions_updated` → «Permisos del rol actualizados», `organization_member` → «Miembro»; los actores nulos se muestran como «Sistema».
  - **Coherencia vista → acciones**: un permiso de acción exige el `.read` (vista) de su grupo. `effectivePermissions` (en `shared/rbac.ts`) descarta las acciones sin vista y se aplica al resolver la sesión (`getMembershipContext`), al listar los roles del negocio y al guardar permisos de rol; `togglePermission` mantiene la coherencia en la UI (activar una acción activa también su vista y desactivar la vista desactiva todas las acciones del módulo).
  - Al hacer clic en un permiso se activa/desactiva en ese rol (nuevo `PATCH /api/organizations/roles/:key/permissions`, schema `updateRolePermissionsSchema`, `updateRolePermissions` en el repositorio en una transacción D1 y auditoría `role.permissions_updated`). El propietario siempre conserva todos los permisos; un administrador no puede editar su propio rol ni conceder permisos que no tiene. Los roles se leen de la base (`listRoles` ahora devuelve `permissions`), no de las plantillas estáticas.
  - Nuevos helpers/estilos generales: `ALL_PERMISSIONS` exportado y `PERMISSION_GROUPS` en `shared/rbac.ts`, `PERMISSION_GROUP_LABELS` corrige la clave `org` (antes `organization`, por eso salía «org»), `.badge-row`, y `.check-item` / `.check-box` como versión general de las casillas de menú (`.menu-check`).
- **Configuración – Equipo: editar miembro, columna Correo y selector de columnas**:
  - La tabla muestra **Miembro** (solo el nombre), **Correo** (columna propia), **Rol** (`Badge`), **Estado** (`StatusBadge` con el nuevo mapa `memberStatus` de `lib/status.ts`), **Último acceso** y **Acciones** (botones `icon-button` Editar y Remover). El rol deja de ser un `select` inline; se elimina la regla `.table .select` (ya sin uso).
  - Nuevo botón **Columnas** en la cabecera de la tarjeta (`ColumnSelector`, nueva prop `size`, aquí `sm`) que oculta/muestra Miembro, Correo, Rol, Estado y Último acceso, con persistencia por negocio en `localStorage` (`credibas.settings.members.hiddenColumns`). Va como último botón de la fila (alineada a la derecha) para que su menú se abra hacia dentro de la pantalla.
  - Nuevo modal **Editar miembro** (subtítulo con el nombre): Nombre completo, Correo electrónico, Rol, Estado y Nueva contraseña opcional (`PasswordInput`), en `.field-grid-2`; en el propietario Rol y Estado quedan bloqueados.
  - Backend: `PATCH /api/organizations/members/:id` admite ahora `fullName`, `email`, `password`, `roleKey` y `status` (`updateMemberSchema` con todos los campos opcionales y `refine` de «al menos un cambio»; nueva `updateUserProfile` en el repositorio de usuarios). Valida todo antes de escribir (rol del propietario, no suspenderlo, rol inválido, correo ya usado por otro usuario), revoca las sesiones del miembro si cambia su contraseña (salvo que sea la propia sesión) y audita `member.updated` con `passwordChanged` sin guardar la contraseña.
- **Tarjetas con tabla (`.card-table`)**: dejan de recortar (`overflow: visible`) para que los menús de la cabecera (selector de columnas) puedan sobresalir; las esquinas inferiores las conserva `.table-wrap` (`border-radius` inferior) salvo en las tarjetas con padding del panel (`.card-upcoming`, `.card-payments`).
- **Suscripción – Historial de facturación**: la tarjeta usa el contenedor `card-table` (sin padding lateral ni inferior, como el resto de tarjetas con tabla) y añade el botón informativo flotante (`FieldHint`) que explica qué contiene la sección.
- **Suscripción – días restantes**: el aviso de tolerancia toma el fin real de la gracia del servidor (`graceEndsAt`) y los días de gracia del plan (`plan.graceDays`) en lugar de un valor fijo de 3 días.
- **Planes – solicitud por WhatsApp**: al elegir un plan el modal muestra el plan, el mensaje prellenado con los datos del solicitante y los datos de pago (Billetera Móvil y LAFISE) con botones que abren sus apps; «Enviar por WhatsApp» registra la solicitud y abre el chat. El precio en la lista de planes se muestra más grande.
- **Controles – clases generales**: los inputs, selects y botones usan solo las clases del sistema de diseño (`.input`, `.select`, `.textarea`, `.btn` + variantes, `.icon-button`, `.tab`, `.field`). Se eliminaron clases personalizadas por vista/botón:
  - `btn-edit` → `variant="info"` (nueva variante general `.btn-info` en `Button`/`components.css`).
  - `btn-info-text` / `btn-danger-text` → `.btn-icon-view` / `.btn-icon-reverse` (modificadores de tono generales).
  - `btn-view` → se quitó; la cabecera del modal degrada a solo icono con una regla general (`.modal-header-actions .btn` a ≤480px / `.modal-xl` a ≤340px).
  - `plan-option-qty` → se eliminó; el ancho del input numérico se aplica por estructura (`.plan-option > .input`).
  - `toolbar-date-field` → `.toolbar--installments > .field`.
  - `code-field` → selector semántico general `.input[autocomplete='one-time-code']`.
  - `phone-field-country` / `phone-field-number` → `.phone-field > .select` / `.phone-field > .input`.
  - `document-thumb` → `button.icon-button` dentro de `.document-item`.
  - `icon-button-danger` → movido al sistema de diseño (`.icon-button.icon-button-danger` en `components.css`).
  Las tablas ya no fuerzan `color: inherit` en `.btn`, para que los tonos generales (`.btn-icon-view`, `.btn-icon-reverse`, `.btn-info`) funcionen también en acciones de tabla.
- **Funciones generales**: se centralizó el vocabulario y los helpers repetidos. Nuevo `src/shared/plans/metrics.ts` (`PLAN_METRICS`, `PLAN_METRIC_KEYS`, `planMetricLabel`, `planMetricNoun`, `PLAN_LIMIT_ROWS`, `formatPlanLimit`, `formatPlanLimitValue`) usado por worker (`LIMIT_LABELS`), catálogo de planes, comparativa, constructor de plan, reporte de límites, admin de planes/catálogo, Configuración y Suscripción. `CollectionsPage` usa `slicePage` (antes `paginate` local), `LandingPage` usa `money()` (antes `formatCordobas`), `SettingsPage` usa `formatPlanLimit` (antes `formatLimit`), `PricingLimitsReport` usa `formatNumber`, y Admin de solicitudes muestra los límites con sustantivo (`300 usuarios`) en vez de la clave técnica.
- **Planes – cabecera compacta**: «Elige tu plan» y la **Periodicidad** comparten la fila de cabecera (`.plan-header`: título + etiqueta + segmented al lado) y el segmented usa pestañas de 24px (caja de 30px) como las barras; la tarjeta «Elige tu plan» baja de ~362px a ~294px de alto en escritorio. En pantallas angostas la periodicidad pasa a una segunda línea de 30px, sin solaparse con el botón informativo.
- **Planes – lista de planes compacta**: `.plan-choice-list` pasa a una lista única con borde y separadores (sin tarjeta por plan). Cada `.plan-choice` mide ~39px de alto (antes ~73px) y en tarjetas de `≥520px` muestra todo en una fila: nombre + precio, descripción (con elipsis) y botón; en anchos menores la descripción baja de línea (~58px). El plan actual se marca con fondo `--accent-softer` y una barra interior de acento. El precio usa `--text-base` (15px) y la tarjeta «Elige tu plan» baja de ~562px a ~362px de alto en escritorio. Se eliminaron las reglas heredadas de `.subscription-overview .plan-choice*` (sin uso).
- **Configuración – quitar logo con confirmación**: el botón «Quitar» del bloque del logo ya no elimina directamente; abre un modal de confirmación («Quitar logo», subtítulo con el nombre del negocio, texto explicando que se mostrarán las iniciales y botones Cancelar / Quitar logo). El logo solo se elimina al confirmar y el modal se cierra al terminar.
- **Cabeceras – subtítulo junto al título**: la regla que pone el subtítulo al lado del título cuando el ancho lo permite (con salto de línea si no cabe) pasa a ser general en `components.css` (`.card-header > div:has(> .card-title + .card-subtitle)`) y se quita la versión limitada al simulador. En Configuración las cabeceras de «Datos del negocio» y «Políticas de cobro» bajan a 24px de alto (−19px por tarjeta en escritorio) y en 375px «Políticas de cobro» baja el subtítulo de línea.
- **Configuración – tarjetas compactas**: los campos de «Datos del negocio» y «Políticas de cobro» se agrupan en `.field-grid-2` (2 columnas en escritorio, 1 en móvil), el bloque del logo pasa a una fila de 58px (avatar 44px + texto + botones `.org-logo-actions` a la derecha) y se reduce el alto de ambas tarjetas (~417→299px y ~336→272px en escritorio).
- **Configuración – diseño como los demás módulos**: se quitaron los iconos decorativos de las tarjetas (`.icon-chip` en los 7 títulos), de las pestañas («Roles y permisos», «Apariencia») y del distintivo del plan; los subtítulos quedan alineados con el título; la tabla de **Equipo** usa `card card-table` (tabla a sangre, paginación dentro de la tarjeta) sin estilos inline; los botones de tema usan el componente `Button`. Nueva regla general de subtítulos: sangría solo si el título lleva `.icon-chip`.
- **Simulador – subtítulo junto al título**: el subtítulo de las tarjetas del simulador («Ajusta y observa el resultado al instante.», «7 cuotas · tasa…») se muestra en la misma fila que el título cuando el ancho lo permite y baja de línea si no cabe, ahorrando una línea de alto en escritorio.
- **Simulador – inputs compactos**: los campos de `.simulator-parameters` pasan a la escala compacta de las barras (30px de alto y 12px de texto, `padding-block: 0`, sufijo/`input-group` a 30px) desde 641px; antes usaban 37px/13px. En móvil se mantiene la escala táctil de 38px.
- **Paginación**: el resumen muestra el total de registros (`1 - 10 de 22 préstamos`) y en pantallas estrechas se muestra sin el sustantivo para no recortarse.
- **Cuotas – barra en 3 filas**: los campos de fecha dejan de quedar fijos en `108px` cuando la barra tiene `≤560px` y se reparten la fila como cualquier `.field` (antes dejaban ~280px en blanco a la derecha). La regla compacta de `108px` se limita a `@container (min-width: 561px)` y se eliminó su duplicado dentro de `@media (max-width: 1120px)`.
- **Paginación – alto en escritorio**: la barra baja de ~48px a ~37px con menos padding vertical (`padding: 0.3rem var(--space-4)`; `--table-pagination-height: 38px`). En móvil (`≤640px`) y en `.card-table` se mantienen el padding `4px 6px` y los botones táctiles.
- **Paginación – tamaño por defecto**: pasa de 10 a **15** filas por página (selector 10, 15, 20, 50 y 100) para aprovechar mejor la altura de la tabla; el panel conserva 10 filas en «Próximos vencimientos» y «Pagos», y el `min-height` de `.table-wrap` se ajusta a 15 filas.
- **Barras de listados**: en 2 filas (561-1001 px de ancho de barra) los filtros llenan la primera fila y el buscador comparte la segunda con las acciones (que conservan su ancho natural y se alinean a la derecha en vez de estirarse como botones largos), de modo que no quedan huecos al cambiar la resolución; en móvil (≤640 px de viewport) las acciones siguen a todo lo ancho para el área táctil y en Cobros la barra cabe en una sola fila. Pagos, con cinco controles, mantiene dos filas hasta 1100 px de barra y pasa a una fila desde 1102 px.
- **Fechas – campos vacíos**: el campo `input[type=date]` mantiene el placeholder `día/mes/año` al enfocarlo o hacer clic (se oculta la máscara nativa `dd/mm/aaaa` y el resaltado del segmento); el clic abre el calendario nativo (`showPicker()`). Si se escribe con el teclado se revela el editor nativo (`is-editing`) para ver lo que se teclea; antes los dígitos quedaban invisibles y la máscara se solapaba con el placeholder.
- **Estilos**: el botón informativo dentro de `.card-table` queda excluido del inset lateral para conservar la esquina superior derecha de la tarjeta.

### Añadido

- **Documentación en línea**: guía `docs/INLINE-DOCUMENTATION.md` con las reglas de comentarios, unidades y nombres para encontrar variables con facilidad.
- **Planes**: selector de planes por defecto (stock) en `/app/planes`, con periodicidad mensual o anual, precio del plan y confirmación de la solicitud; el plan gratuito se activa desde su propia tarjeta y muestra «Ya utilizado» si el negocio ya lo consumió.

## [Sin publicar] — 2026-12-11

### Añadido

- **Equipo**: alta directa de usuarios desde Configuración → Equipo con correo interno generado (`nombre@credibas.nic`, configurable con `MEMBER_EMAIL_DOMAIN`) y contraseña temporal visible una sola vez. El actor no puede asignar roles con más permisos que los suyos.
- **Roles y permisos**: pestaña con el plan del negocio (Simple, Profesional, Business o Personalizado), sus módulos activos y los módulos y permisos exactos de cada rol.
- **Formato de fecha**: el negocio elige Día/Mes/Año (predeterminado), Mes/Día/Año o Año-Mes-Día; la preferencia se aplica a todas las fechas visibles de la aplicación.
- **Selector de columnas**: disponible en Pagos, Clientes, Préstamos, Cuotas y en los movimientos de Caja. La selección se guarda en el navegador por vista.

### Cambiado

- **Marca**: la organización de demostración pasa a llamarse **Financiera Credibas**; el logo y el texto de la barra lateral se ven más grandes sin cambiar el alto del encabezado ni el tamaño del contenedor.
- **Encabezados de vista**: se retiraron título, descripción e icono de todas las vistas; el topbar muestra el nombre de la página como encabezado y solo quedan las acciones alineadas a la derecha.
- **Panel**: se retiró el contenedor de accesos rápidos del encabezado (Registrar pago, Cliente, Nuevo préstamo).
- **Préstamos, Cobros y Reportes**: las acciones se movieron a la barra de filtros, en una sola fila con los filtros a la izquierda y las acciones a la derecha.
- **Exportaciones**: Clientes, Préstamos y Pagos descargan archivos XLSX; se simplificó el botón a «Excel» y los filtros de Pagos se compactaron para conservar una sola fila en pantallas medianas.
- **Panel**: las gráficas usan **Chart.js 4.4.7 desde jsDelivr** (versión fija con SRI, cargada solo al abrir el panel). La de barras (últimos 3 meses) incluye tooltips, ejes con montos, clic por mes y un panel lateral con el detalle del mes seleccionado y los totales del período; se agregó una gráfica de pastel de composición de la cartera (vigente vs. mora) con montos, porcentajes y total.
- **Pagos**: selector para mostrar u ocultar columnas en el encabezado (se recuerda en el navegador), filtros de fecha con placeholder «día/mes/año», acción de detalle solo con el icono, columna **Acciones** rotulada, valores alineados a la izquierda salvo **Estado** y **Acciones** (centrados), iconos de acción con color (detalle y revertir), filas con espaciado más ajustado y estados simplificados a **Pagado** (verde) y **Anulado** (rojo).

## [0.1.0] — 2026-11-21

Primera entrega funcional: fundación completa de Credibas.

### Añadido

- **Identidad y sitio público**: landing con hero, bento de funcionalidades, cómo funciona, vista previa de calendario, seguridad, precios, FAQ y CTA; páginas de funcionalidades, precios, contacto, términos y privacidad; 404.
- **Sistema visual**: tokens de marca (`#101817`, `#35D6A0`, `#F0F4F2`), tipografías Sora/Manrope autoalojadas, componentes (botones, campos, badges, tablas, modales, toasts, paginación, vacíos, skeletons), layouts público y privado, responsive verificado sin desbordes.
- **Logotipo CB** geométrico en SVG (monograma integrado C+B), favicon y manifiesto.
- **Autenticación**: registro, verificación de correo, login, logout, recuperación y restablecimiento de contraseña, cambio de contraseña, gestión de sesiones, invitaciones.
- **Multi-tenancy**: organizaciones, membresías, cinco roles del sistema con permisos atómicos, aislamiento verificado por pruebas.
- **Clientes**: CRUD con búsqueda, filtros, paginación, referencias, notas, estado, estadísticas y documentos en R2.
- **Préstamos**: motor financiero (interés plano, cuota fija, capital constante), frecuencias diaria a mensual y personalizada, vista previa del calendario, comisiones, mora, gracia, reestructuración versionada, cancelación.
- **Cuotas**: calendario por préstamo, vista global con filtros por estado y fecha, mora acumulada.
- **Pagos**: registro con distribución automática (mora → interés → capital → comisión), abonos a capital con reamortización, comprobante por correo, reversión auditada.
- **Cobros**: agenda por rango de días, asignaciones a cobradores, gestiones y promesas de pago.
- **Caja**: apertura, movimientos automáticos por pago/desembolso, movimientos manuales, cierre con arqueo y diferencia.
- **Reportes**: dashboard con KPIs reales, colocación vs. cobranza, próximos vencimientos, actividad reciente; cartera, morosidad, envejecimiento, pagos por período y flujo de caja; exportación CSV.
- **Suscripciones**: planes y límites en base de datos, motor de límites centralizado, cambio de plan, cancelación/reanudación, facturas, pagos manuales y webhook firmado idempotente.
- **Panel de plataforma**: resumen global con MRR/ARR, organizaciones con consumo y estado, gestión de planes y límites, confirmación de pagos.
- **Infraestructura**: `wrangler.jsonc` con D1, R2, Queues y Cron; migraciones versionadas; colas para correo, recordatorios y limpieza; cron de vencimientos y mora.
- **Seguridad**: PBKDF2, sesiones hasheadas, CSRF por origen, rate limiting, bloqueo progresivo, headers, validación Zod, auditoría, uploads validados.
- **Pruebas**: 21 pruebas (motor financiero, fechas, dinero, mora, distribución, aislamiento multi-tenant, ciclo de pagos y reversión) ejecutadas en el runtime de Workers.
- **Documentación**: README, ARCHITECTURE, DATABASE, FINANCIAL-CALCULATIONS, SECURITY, DEPLOYMENT, ENVIRONMENT, SUBSCRIPTIONS y este CHANGELOG.

### Pendiente

- Crear recursos reales de Cloudflare y desplegar.
- Integrar proveedor de pagos compatible con Nicaragua (previa verificación).
- Exportación PDF/XLSX (hoy CSV y vista imprimible).
- Notificaciones por WhatsApp.
- 2FA para roles administrativos.
- Estudio de mercado para validar precios.
- Revisión legal de términos y privacidad.
