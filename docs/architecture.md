# Arquitectura de NeonPrint

Mapa del sistema tal como está (verificado en el código el 2026-12-27). Describe lo que
existe, no lo que se desea. Para empezar a programar, primero la [guía](guia-programador.md);
las decisiones vigentes están en [`docs/adr/`](adr/README.md) y las reglas de negocio, en
`.opencode/context/neonprint-business-context.md`.

## 1. Vista general

```text
Navegador (React 19 + Vite 7, JavaScript)
 ├─ supabase-js (clave publicable) ──────────► Supabase: Auth, Postgres (RLS + RPC), Realtime
 └─ fetch /api/* (Bearer token) ──► Vercel Functions (api/*.js)
                                      └─ server/*-handler.js ──► Supabase (service role) y Cloudflare R2
Supabase pg_cron ──► Edge Functions: browser-push, purge-old-orders
Vercel Cron (03:00) ─► /api/cron/order-asset-cleanup
```

| Capa | Tecnología | Dónde |
|---|---|---|
| Interfaz | React 19, react-router 7, Tailwind 4 + CSS por componente | `src/` |
| API | Vercel Functions que delegan en handlers | `api/`, `server/` |
| Datos | Supabase (Postgres, RLS, RPC, Realtime) | `supabase/migrations/` |
| Archivos | Supabase Storage y Cloudflare R2 | `server/storage-gateway.js` |
| Tareas | Vercel Cron y `pg_cron` + Edge Functions | `vercel.json`, `supabase/functions/` |
| Calidad | Vitest (jsdom), ESLint, Playwright, Food Taster | `src/__tests__`, `e2e/`, `.github/workflows/` |

No hay TypeScript.

## 2. Frontend (`src/`)

- **Entrada:** `main.jsx` → `App.jsx`. Proveedor: `AuthProvider` (`src/contexts/`).
- **Rutas** (`App.jsx`), cada pantalla protegida con `ProtectedRoute allowed={[roles]}`:

| Ruta | Pantalla | Roles |
|---|---|---|
| `/` | Lobby (inicio de sesión) | público |
| `/track/:token` | Seguimiento público | público |
| `/dashboard` | `page-admin.jsx` (Administración) | `admin` |
| `/page-seller` | `page-semi-admin.jsx` (Semi-Administrador) | `semi_admin` |
| `/designer` | `page-designer.jsx` | `designer` |
| `/billing` | `page-billing.jsx` (Control de facturación) | `billing` |
| `/quote` | `page-quote.jsx` (Caja) | `quote` |
| `/production` | `page-production.jsx` | `digital_producer`, `dtf_producer`, `ploteo_producer` |
| `/delivery` | `page-delivery.jsx` | `delivery` |

- **Cada rol es una página que solo une componentes**, con los suyos en `src/components/<rol>/`.
- **Administración** ([ADR 0012](adr/0012-administracion-para-el-dueno.md)): `page-admin.jsx` une las partes de `src/components/admin/` (`AdminHome`, `AdminOrders`, `AdminClients`, `AdminMoney`, `AdminTeam`, `AdminShop`), la orden `AdminOrderPage` y sus ventanas (`AdminOrderWindows`). `adminTabRoute.js` dice qué parte es cada `?tab=`. Los números de Inicio los suma la base de datos: `src/services/adminBusinessService.js` los pide, `useBusinessSummary` los mantiene al día y `businessSummaryView.js` los pone en palabras; las gráficas son piezas propias, sin librería. `OrderFinder` es el buscador del encabezado y `LookWindow`, la respuesta para quien pregunta. Lo que se puede hacer con una orden lo decide `admin_order_action_policy` en la base de datos; `adminOrderActions.js` le pone texto y lugar, y `src/services/adminOrdersService.js` lo ejecuta. Las órdenes usan la misma tabla que el Semi-Administrador (`semi-admin/orderColumns.jsx`); las facturas, solo en tabla (`InvoiceBoard` con `onlyTable`). Las demás listas son `AdminTable` con las columnas de `AdminColumns`.
- **Administración en una orden** ([ADR 0015](adr/0015-administracion-con-el-rol-de-la-etapa.md)): `HatOrder` (`src/components/hats/`) abre la orden con la pantalla del rol que tiene el siguiente paso, montada como quien la tiene, y `HatBar` cambia a un rol anterior. `adminHats.js` dice qué rol es y qué se corrige todavía. `AdminOrderPage` queda para lo que nadie trabaja: bloqueada, cancelada o archivada. `StartPicker` elige dónde empieza una orden nueva y con quién. Lo que Administración cambia se lo dice a quien la tiene `OrderReviewCard`, con `useOrderEventReviews`.
- **Analítica** ([ADR 0014](adr/0014-analitica-del-negocio.md)): última parte de Administración, en `src/components/analytics/`. `Analytics` lleva el periodo y une las cinco vistas (`AnalyticsOverview`, `AnalyticsMoney`, `AnalyticsWork`, `AnalyticsClients`, `AnalyticsFuture`) y la ventana de gastos `CostsWindow`. La base de datos suma (`admin_business_analytics`), `businessPeriods.js` sabe de periodos, `businessAnalyticsView.js` convierte las sumas en lo que se ve, `businessAnalyticsWords.js` lo pone en frases y `salesForecast.js` proyecta. Las gráficas (`src/components/charts/`) son piezas propias, sin librería. Lo que aún no tiene historia lo dice `NotYet`.
- **Equipo** ([ADR 0020](adr/0020-equipo-y-productividad.md)): `AdminTeam` une Personas (`TeamPeople`: la tabla del tablero, `OrderTable`, con una franja por departamento que arma `adminTeamView.js`) y Productividad (`TeamProductivity`), en `src/components/team/`. La base de datos suma (`admin_team_productivity`) y `teamProductivityView.js` compara y lo pone en palabras. Comparte con Analítica el periodo: `usePeriodNumbers`, `PeriodBar` y `NumbersWait`.
- **El tablero compartido** (`src/components/workbench/orderboard/`): las listas de todos los apartados, en cartas o en tabla, con contadores, filtros y paginación. El tablero solo dibuja: el presentador de cada apartado (`designerOrderView.js`, `quoteOrderView.js`…) decide textos, colores y botones de cada orden a partir de sus reglas (`*OrderRules.js`), y la página ejecuta la acción. El tablero se adapta al ancho disponible: mide cuántas cartas caben a lo ancho (`src/hooks/useGridColumns.js`) y la página pide cuatro filas completas (`getBoardPageOptions`). Las listas abren en tabla; la vista que elija cada quien (cartas o tabla) se recuerda por usuario y pantalla en ese navegador (`src/hooks/useSavedViewMode.js`). El encabezado es la barra `BoardHeader` del mismo tablero, siempre a la vista en todos los apartados (la deja fija `BoardPage`; lo que también queda fijo se coloca debajo con `--ob-page-top`), de lado a lado, con su contenido alineado con las cartas por el margen `--ps-orders-side`; todos los apartados lo usan a través de `BoardPage`. Las etapas (`src/utils/orderStage.js`) y sus colores son los mismos para cualquier apartado que use el tablero. Las ventanas se montan sobre `workbench/BoardWindow`, una tarjeta al centro que en el celular sube desde abajo. Lo que va dentro (campos, botones, avisos) está en `workbench/BoardForm.css`; para elegir una persona se usa `PersonPicker` y para confirmar algo, `ConfirmWindow`. Lo que se repite entre apartados son piezas compartidas: los campos de los formularios (`workbench/orderforms/`: cliente, prioridad, entrega y `ReasonWindow`, que pide un motivo), la pantalla del detalle (`workbench/orderpage/`), los avisos (`BoardNote`) y los mensajes de una lista vacía, sin resultados o sin conexión (`orderboard/boardMessages.js`). Archivar (`orders/ArchiveOrderWindow`), asignar Diseño, Caja o Entrega (`ui/AssignModal`) y enviar a Producción (`orders/ProductionAssignmentModal`) usan esas mismas ventanas en todos los apartados. Los colores, tamaños de letra y redondeos salen solo de `workbench/tokens.css`; `board-styles-contract.test.js` falla si una hoja del tablero escribe uno a mano. `src/hooks/useModalLayer.js` da a todas las ventanas el mismo teclado, foco y bloqueo de la página; `src/hooks/useClientForm.js` registra clientes para Diseño, el Semi-Administrador y Administración.
- **Diseño:** `page-designer.jsx` solo une piezas: `BoardPage` (encabezado y fondo) con `BoardBell`, la lista `DesignerOrders`, el detalle `DesignerOrderPage` y las ventanas `DesignerOrderWindow` (nueva y editar), `ClientWindow`, `MaterialWindow`, `ReturnOrderWindow` (la misma en Diseño, Control y Caja), `PassOrderWindow` (a otro diseñador), `CancelOrderWindow` y `ReturnToCashierWindow`. Las órdenes las lee `src/hooks/useDesignerOrders.js` (todas las del diseñador: contadores, búsqueda y filtros se calculan en el navegador) y las acciones viven en `src/services/designerOrdersService.js`; ninguna escribe en las tablas, todas llaman funciones de la base de datos que vuelven a revisar permisos, etapa y versión. Lo que falta para Caja y lo que se puede hacer está en `designerOrderRules.js`; textos y botones, en `designerOrderView.js`. En el detalle, `src/hooks/useDesignerFiles.js` guarda cada archivo cuando ya tiene nombre, área, tipo (si el área tiene más de uno) y responsable. El detalle es una pantalla propia hecha con las piezas compartidas de `workbench/orderpage/` (`OrderPage`, `OrderSteps`, la ficha oscura `OrderSummary`, `OrderWorkCard`, `OrderVoucher`, `OrderFileCard`, `OrderClientCard`, `OrderHistoryCard`), las mismas de los demás; cada apartado las une en su página y decide los textos en su presentador: el recorrido y los botones llevan los colores de las listas y el resto va en blanco, con rojo solo para lo que está mal o atrasado. `src/hooks/useOrderPage.js` le da su enlace (`?orderId=`; `useOrderAddress` es solo la dirección, para una lista que llega por páginas): recargar la conserva y el botón atrás del navegador la cierra. La lista queda montada debajo (`covered` en `BoardPage`), con sus filtros y su lugar. El trabajo se guarda con su botón, y también al salir o al pulsar una acción de la orden (`src/hooks/useOrderDescription.js`); cuando no se puede editar se ve igual pero es texto, no un campo, con el botón bloqueado y un aviso breve. Lo que todavía no existe se dibuja con `OrderEmpty`, y su ilustración (`workbench/EmptyArt`) es la misma de la caja donde se sube el voucher. `OrderEvents` dibuja el historial con lo que arma `src/hooks/useOrderEvents.js`, que decide el icono de cada movimiento; una historia larga muestra los últimos cinco y un botón para verlos todos. Lo que está a medias y las subidas siguen aunque se salga de la orden (`src/hooks/useKeptState.js`); por eso no se pregunta al salir. Para elegir, soltar o pegar archivos se usa `orderforms/DropField` en todas partes: un clic deja la caja lista para Ctrl + V, y doble clic, un toque o Enter abren los archivos de la PC. `orderforms/UploadProgress` muestra cada subida.
- **Caja:** `page-quote.jsx` une la lista `QuoteOrders`, la orden `QuoteOrderPage`, los créditos `QuoteCredits` y la ventana `PaymentWindow` (`src/components/quote/`). `PaymentFields` es el cobro (factura y estado), el mismo en la ventana y en la ficha Cobro de la orden, con la memoria de `src/hooks/usePaymentForm.js`. Lo que Caja puede hacer está en `quoteOrderRules.js`, los textos y botones en `quoteOrderView.js` y `quoteCreditView.js`, los filtros en `quoteOrderFilters.js`, y las acciones en `src/services/quoteOrdersService.js` y `quoteCreditsService.js`, todas funciones de la base de datos atadas a la versión que se vio. En la orden, Caja ve solo Cobro, Voucher, Trabajo, Cliente y la ficha para autorizar: ni archivos ni historial; si falta un archivo o su área, la ficha lo dice en una línea. En Créditos cada cliente tiene su enlace (`?view=credits&client=`, `useCreditsAddress`) y `useQuoteCredits` lee facturas y recordatorios y los atiende a su hora con el reloj del servidor. Las ventanas de `src/components/credits/` (crear recordatorio, recordatorios vencidos y facturas por cobrar) son las mismas en Caja y Administración.
- **Control de facturación** ([ADR 0022](adr/0022-control-de-facturacion.md), interruptor apagado por defecto): `page-billing.jsx` abre la lista de facturas de Caja (`quote/QuoteInvoices`) con `reviews`, y cada una en `billing/ReviewInvoicePage`: qué se cobra, el trabajo, el voucher y el código que se guarda. `useTakenReview` dice a los demás quién la tiene abierta. Los dos interruptores están en `admin-invoices/FlowSwitches`.
- **Facturas** ([ADR 0009](adr/0009-factura-de-la-orden.md), interruptor apagado por defecto; cómo volver en [facturas-y-regreso.md](facturas-y-regreso.md)): las pantallas están en `src/components/invoices/`. `OrderInvoice` es la factura abierta desde una orden (quien la atiende): `InvoiceEditorPage` para escribirla e `InvoicePage` para leerla, imprimirla o enviarla. `OrderInvoiceCard` la resume en la orden e `InvoiceBoard` es la lista de Caja (`quote/QuoteInvoices`, que cobra con `quote/CollectInvoicePage`) y de Administración (`admin-invoices/`, que también tiene el interruptor). Las reglas están en `src/utils/invoiceRules.js`, los textos y botones en `invoiceView.js`, los montos en `money.js`, y toda acción pasa por `src/services/invoicesService.js`. `useOrderInvoices` lee las de unas órdenes y `useInvoiceList` la lista completa; si la base de datos todavía no tiene facturas, todo se comporta como apagado.
- **Factura express** ([ADR 0013](adr/0013-factura-express.md)): `src/components/express/` tiene la ventana de Diseño (`ExpressWindow`), la de subir lo que falta (`ExpressFilesWindow`), la de cobrar en Caja (`CollectExpressWindow`) y la etiqueta `ExpressTag`. Lo que pide está en `src/utils/expressRules.js`; `useExpressOrders` la crea y sigue subiendo los archivos con la ventana cerrada, por medio de `src/services/expressService.js`.
- **Producción** ([ADR 0010](adr/0010-produccion-por-archivo-e-impresora.md)): `page-production.jsx` une piezas de `src/components/production/` y ejecuta las acciones. `WorkBoard` es el tablero de tres pasos, el mismo para DTF, Digital y Ploteo; `ShareBoard` es donde el líder reparte, con `PrintersPanel` al lado; `ProductionOrderPage` es el archivo abierto, sobre `orderpage/WorkPage`. `src/utils/productionWork.js` convierte las órdenes en trabajos (paso, orden de la cola, impresoras) y `src/services/productionService.js` tiene todas las lecturas y funciones. `useProductionOrders` lee las órdenes y el área, `useProductionNews` lo que acaba de llegar y `useSavedPrinter` la impresora de esa computadora (en un área sin líder, el tipo de trabajo). Administración ve cada departamento en `admin/AreaList` y elige el líder y las impresoras con las ventanas de `admin-production/`. Los tipos están en `PRINT_TYPES` (`constants.js`). `WorkCard` es la carta pequeña y `StopWindow` para un trabajo o todos los de su máquina ([ADR 0019](adr/0019-trabajo-parado-y-cartas-pequenas.md)); los demás apartados lo leen con `getStoppedWork` (`orderStage.js`). Las marcas 911 y Express de cualquier lista son `orderboard/OrderMarks`.
- **Entrega** ([ADR 0011](adr/0011-quien-entrega-la-orden.md)): `page-delivery.jsx` une la lista `DeliveryOrders` (cartas `DeliveryCard`, o tabla), la orden `DeliveryOrderPage` y sus ventanas (`src/components/delivery/`). `src/utils/handover.js` dice quién puede entregar, cuándo y qué se escribió, y es el mismo para Diseño y el Semi-Administrador, que usan la misma `DeliverOrderWindow`. Los textos y botones están en `deliveryOrderView.js`, los contadores y el orden en `deliveryOrderFilters.js`, y las funciones de la base de datos en `src/services/deliveryService.js`.
- **Semi-Administrador** (ADR 0011): `/page-seller` abre `page-semi-admin.jsx` para ese rol. `SemiAdminOrders` es la lista (contadores por etapa, y Me toca, Mis órdenes o Todas), `HoldersCard` dice quién tiene cada etapa y `TakeWindow` pide el motivo para tomar una. No repite pantallas: la orden que diseña es `DesignerOrderPage`, la factura que cobra es la de Caja, y las demás son `SemiAdminOrderPage`, hecha con las mismas piezas. Las reglas están en `semiAdminOrderRules.js`, los textos y botones en `semiAdminOrderView.js`, y sus acciones propias en `src/services/semiAdminOrdersService.js`.
- **Lo que comparten Diseño y Caja:** `src/hooks/useOwnOrders.js` (todas las órdenes de una persona, refrescar una y mostrar un cambio al momento), `src/utils/orderListFilters.js`, `src/hooks/useClients.js` con `orderforms/ClientSearch`, y `orderpage/WorkPage`, el armazón de una pantalla de trabajo, también para lo que no es una orden.
- **Acceso a datos:** ningún componente habla con Supabase. Lo hacen `src/services/` (lecturas y toda función que escribe) y los hooks que mantienen una lista al día; de las páginas, solo la de inicio de sesión.
- **Lo que antes se decía por fuera** ([ADR 0018](adr/0018-lo-que-se-decia-por-fuera.md)): `src/components/requests/` tiene lo que pidió el cliente (`OrderRequestsCard` y `RequestWindow`; `RequestFields` es también el campo de `NewOrderWindow`), con `useOrderRequests`, `useRequestDraft` y `orderRequestsService.js`. `useOrderPriority` marca y quita el 911. En Producción, `ProblemWindow` devuelve un archivo y Diseño responde en su fila (`DesignerFileRow`); `getReturnReason` (`orderStage.js`) es la única que dice si una orden está devuelta y por qué. En `src/components/invoices/`, `CashCountWindow` es el cuadre del día (suma `cashCount.js`) y `CorrectInvoiceWindow` corrige una factura cobrada (`checkCorrection`, en `invoiceRules.js`).
- **Tiempo real:** `src/utils/realtimeCoordinator.js` abre un canal privado por persona, junta los cambios, reparte las lecturas entre las ventanas y vuelve a leer al recuperar la conexión ([ADR 0016](adr/0016-avisos-en-vivo-y-lecturas-repartidas.md)). Se usa con `useOrdersRealtimeSync` y, para lo que es solo de una persona, con `useOwnRowsRealtime`.
- **Errores al usuario:** `src/utils/userFacingError.js` (`toUserMessage`) convierte errores técnicos en un mensaje claro con referencia.
- **Fechas civiles:** `toDisplayDate` en `src/utils/constants.js` para valores `YYYY-MM-DD`.
- **Estilos:** cada componente tiene su hoja al lado. `src/css-components/` guarda la base común de las páginas (variables, barra de desplazamiento y la ventana `ps-modal`) y Tailwind 4 entra desde `index.css`.

**Lo nuevo es siempre verde.** Una orden o factura que esa persona no ha abierto se marca con `NewOrderBadge` (invisible; la carta o fila que lo contiene se pinta de verde en `OrderBoard.css`) y se apaga al abrirla. Con `at`, si acaba de llegar, además entra con su movimiento; las demás se corren (`useSlideOnArrival.js`) y el contador sube (`useRises.js`). Lo pendiente de abrir sale de `useNewOrderAssignments.js`; en Ventas es la orden recién creada, por 8 segundos. No se usa el color de la etapa para lo nuevo.

**La hora es la del servidor.** Todo lo que decide con "ahora" o "hoy" usa `getNow()` (`src/utils/serverTime.js`), nunca `new Date()`: el reloj de una computadora puede estar mal. `AuthProvider` la pide al entrar y la renueva. La duración de la sesión se cuenta desde que llega (`resilientFetch.js`), y las fechas que se guardan y se comparan en la base de datos las pone ella. El día es el de Santo Domingo.

## 3. Backend (`api/` y `server/`)

Cada archivo de `api/` es una función Vercel que aplica `rateLimit` y delega en un handler.

| Función | Handlers (`server/`) |
|---|---|
| `api/admin.js` | usuarios (listar, crear, actualizar, estado) y retiro de empleados y clientes |
| `api/files.js` | `storage-gateway.js` (timeout 60 s) |
| `api/tracking.js` | `public-tracking-handler.js` |
| `api/cron/order-asset-cleanup.js` | limpieza y reconciliación de archivos |

`vercel.json` envía a `index.html` todo lo que no es de `/api`. En desarrollo, `vite.config.js` sirve las mismas acciones; una acción nueva se escribe en los dos sitios.

**Autorización:** el handler valida el Bearer token con Supabase Auth, lee `profiles.role` y comprueba estado activo (`server/auth-middleware.js`); solo entonces usa la `service_role`. La autoridad es siempre `profiles.role`, nunca `user_metadata`.

## 4. Datos (Supabase)

- **Esquemas:** `public` (tablas de negocio y RPC), `private` (funciones internas `SECURITY DEFINER`, p. ej. creación de órdenes con archivos), `storage`.
- **Migraciones:** `supabase/migrations/` tiene solo los cambios, no las tablas base. Una base nueva se crea con `npm run db:bootstrap-staging`: el baseline y todas las migraciones que siguen (ver [`supabase/README.md`](../supabase/README.md)).
- **Seguridad:** RLS en las tablas y RPC `SECURITY DEFINER` para las operaciones sensibles. Escrituras críticas (crear orden, enviar a Producción, resolver pagos) van por RPC.
- **Referencia:** `production_areas` (digital, dtf, ploteo) y `order_workflow_policies` (plazos por estado y prioridad).

## 5. Flujo de una orden

```text
Pending → in_Design → in_Quote → in_Production → in_Termination → in_Completed → in_Delivered
                                                                         (cancelled es terminal)
```

| Etapa en la interfaz | Estado | Rol que actúa |
|---|---|---|
| Creación | `in_Design` si la crea Diseño o Administración; `Pending` hasta que el Semi-Administrador la envía | `designer`, `admin` o `semi_admin` |
| Diseño | `in_Design` | `designer` |
| Caja | `in_Quote` | `quote` (registra el pago y autoriza Producción) |
| Producción | `in_Production` | productor del área (`digital`, `dtf`, `ploteo`); en Ploteo, el líder reparte |
| Terminación | `in_Termination` | productor |
| Completada | `in_Completed` | productor → asignación a `delivery` |
| Entrega | `in_Delivered` | `delivery`; también quien la diseñó, o el `semi_admin` si es suya |

`admin` ve y puede intervenir en todas las etapas. Los valores canónicos están en `ORDER_STATUS` (`src/utils/constants.js`).

**Con facturas (ADR 0009).** Con el interruptor encendido, a Caja llega la factura y no la orden: enviarla mueve la orden a `in_Quote`, y el primer pago la autoriza para Producción. Una factura express, además, pasa sola a Producción en cuanto está cobrada y tiene sus archivos (ADR 0013).

**Control de facturación (ADR 0022).** Con su interruptor encendido, la factura espera primero en Control (`needs_review`): la orden ya está en `in_Quote`, pero Caja no puede cobrarla hasta que tenga su código.

**Quien atiende crea, Diseño completa (2026-12-16).** Quien atiende sin diseñar (hoy, el Semi-Administrador) crea la orden con cliente, tipo y fecha opcional (`NewOrderWindow` con `sellerOrdersService.js`; después solo cambia cliente, entrega y factura en `EditOrderWindow`); la descripción queda `null`. El diseñador asignado la completa con `designer_update_full_order`, que ya no exige ser el creador, y `designer_send_order_to_quote_with_files` rechaza el envío a Caja sin descripción. La regla de "por completar" está en `src/utils/orderCompletion.js`. Migración: `supabase/migrations/20261216210000_sales_minimal_create_designer_completes.sql`.

## 6. Archivos

`order_files` es el registro canónico. `STORAGE_PROVIDER` decide el destino: `supabase` (por defecto), `r2`, o `hybrid` (a R2 solo los archivos de `order-docs` por encima de `R2_UPLOAD_THRESHOLD_MB`). `payment-invoice` es privado y se entrega con URL firmada. Ver [ADR-0002](adr/0002-almacenamiento-hibrido-supabase-r2.md).

## 7. Tareas programadas

| Tarea | Origen | Efecto |
|---|---|---|
| `order-asset-cleanup` | Vercel Cron, 03:00 | procesa la cola de borrado y reconcilia archivos huérfanos |
| `browser-push` | `pg_cron` → Edge Function | envía notificaciones push |
| `purge-old-orders` | `pg_cron` → Edge Function | purga órdenes antiguas (probar siempre con `dry_run: true`) |
| `purge-expired-notifications-daily` | `pg_cron` | limpia notificaciones vencidas |

## 8. Entornos y despliegue

- **Producción:** proyecto Supabase de producción y un proyecto Vercel. **Staging:** proyecto Supabase aparte (`docs/staging-setup.md`).
- **CI:** `food-taster.yml` (lint, pruebas, build y smoke con Playwright) corre en cada PR; `post-deploy-health.yml` valida producción tras desplegar.
- **Puerta de calidad:** `main` exige `Quality checks` y `Food Taster gate`. Detalle en [`docs/food-taster.md`](food-taster.md) y [`docs/environments.md`](environments.md).

## 9. Deuda conocida

Medida el 2026-12-27.

- `storage-gateway.js` hace demasiado.
- La base de datos conserva las funciones `seller_*` del módulo de Ventas, que ya nadie llama (ADR 0022).
- `src/utils/`, `src/hooks/` y `src/__tests__/` están en una sola carpeta cada uno, sin dividir por apartado.
- La mitad de las pruebas lee código como texto; avisan de un cambio, no de un error.
- `server/` usa funciones de `src/utils/`; falta una carpeta común a los dos lados.
- Sin verificación de tipos ni límites automáticos entre módulos.
- Node 22 en las pruebas de GitHub frente a Node 24 en Vercel.
