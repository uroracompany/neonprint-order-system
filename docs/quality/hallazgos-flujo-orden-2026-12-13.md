# Hallazgos de calidad: flujo de la orden (staging)

Fecha: 2026-12-13 · Entorno: staging (`neonprint-staging`) en `localhost:5180` · Rol probado: Diseñador.
Meta: nivel empresarial (empresa con 10 años en el sector y clientes). Este documento se va ampliando a medida que se prueba cada etapa.

## Estado del recorrido

| Etapa | Rol | Estado |
|---|---|---|
| Crear cliente (inline) | Diseñador | Probado |
| Crear orden con voucher | Diseñador | Probado (tras corregir 2 brechas de staging) |
| Subir y configurar archivo de producción | Diseñador | Probado |
| Enviar a Caja | Diseñador | Probado |
| Caja registra pago y autoriza | Caja (`quote`) | Probado |
| Enviar a Producción | Diseñador | Probado |
| Producción, Terminación, Completada, asignar Entrega | Productor DTF | Probado |
| Entrega | Delivery | Probado |
| Vista Admin / KPIs | Admin | Pendiente (necesita `service_role` de staging, ya configurada) |

## A. Defectos del entorno de staging (corregidos)

| # | Hallazgo | Causa | Corrección |
|---|---|---|---|
| E1 | Crear orden fallaba: `schema "private" does not exist` (HTTP 400 en RPC `designer_create_order_with_voucher`) | El baseline solo volcó `public` y `storage`; producción tiene un esquema `private` con 2 funciones | `supabase/baseline/002-private-schema.sql`, anexado a `schema.sql`; aplicado en staging |
| E2 | El selector "Área de producción" salía vacío; sin políticas de antigüedad de órdenes | El baseline era solo estructura: faltaban datos de referencia | `supabase/baseline/003-reference-data.sql` (3 áreas, 12 políticas); aplicado en staging |
| E3 | Subida de voucher respondía 500 | `SUPABASE_SERVICE_ROLE_KEY` vacía a propósito en `.env.staging.local` | El usuario puso la clave de staging; servidor reiniciado |

Lección: `scripts/verify-staging-schema.mjs` debe contar también el esquema `private` y las filas de referencia, para detectar estas brechas sin probar a mano. Pendiente.

## B. Hallazgos de producto (UI, UX, funcionalidad)

Gravedad: **Alta** = bloquea o confunde en uso normal · **Media** = fricción real · **Baja** = pulido.

| # | Área | Hallazgo | Gravedad | Ajuste propuesto |
|---|---|---|---|---|
| 1 | Errores | Un 500 del servidor se muestra como "No se pudo subir el Voucher. Verifica el formato y el tamaño", culpando al archivo | Alta | Distinguir error de servidor ("Servicio no disponible, reintenta") de error de archivo; mostrar id de incidente y registrarlo |
| 2 | Errores | La RPC devolvió el mensaje técnico crudo `schema "private" does not exist` en la alerta al usuario | Alta | Nunca mostrar mensajes de Postgres; mapear a mensaje genérico + código de soporte |
| 3 | Estado del formulario | Al recargar la página se pierde la orden en edición, sin aviso ni borrador | Media | Guardar borrador local y avisar antes de cerrar o recargar con datos sin guardar |
| 4 | Responsive | En ventana ≤ ~720 px el detalle de orden usa un pie fijo que ocupa ~70 % de la altura y deja ~130 px de contenido; la pestaña Archivos es casi inutilizable | Alta | Pie compacto o no fijo en pantallas pequeñas; probar 768/1024 |
| 5 | Mensajes | El botón de enviar dice "Espera a que termine el guardado de archivos" cuando en realidad no hay archivos o falta completarlos | Media | Mostrar el motivo real: "Sube un archivo", "Falta área", "Falta responsable" |
| 6 | Ayuda contextual | El banner "Siguiente acción" explica bien el bloqueo (positivo), pero queda oculto por el pie en pantallas pequeñas | Media | Ver #4 |
| 7 | Tarjeta de orden | Muestra "Vendedor: Staging designer" para una orden creada por un diseñador (no hay vendedor) y "Sin archivos" aunque ya tiene voucher | Media | Etiqueta "Creada por" o ocultar el campo; contar o diferenciar el voucher |
| 8 | Notificaciones | El diseñador recibe notificaciones de sus propias acciones (contador 1→2→3 con una sola orden) | Media | No notificar al actor; agrupar eventos |
| 9 | Consola | 415 `DESIGNER_PREVIEW_UNSUPPORTED` aparece como error rojo en consola en una respuesta de negocio esperada | Baja | Responder 200 con `previewable:false` o no pedir vista previa de formatos no soportados |
| 10 | Login | Pie "© 2025 NeonPrint28": año vencido y "28" sin sentido | Baja | Año dinámico y texto correcto |
| 11 | Sesión | Tras reiniciar el servidor se pidió iniciar sesión otra vez aunque existe el flag `np_auth_remember` | Baja | Verificar la política de "recordar sesión" |
| 12 | Rendimiento | Carga inicial en dev superior a 60 s en frío con solo "Cargando…", sin esqueleto | Media | Esqueleto de pantalla; medir el build de producción con Lighthouse |
| 13 | Flujo | Para un cliente nuevo hay un modal dentro de otro modal ("Agregar cliente" dentro de "Nueva orden") | Baja | Mantener, pero conservar el foco y el texto ya escrito (ya lo hace; positivo) |
| 14 | Regla de negocio | La orden exige voucher aunque el pago pueda ser de prueba o crédito | A confirmar | Confirmar con negocio |
| 15 | Navegación del flujo | Para enviar a Caja hay tres pasos: archivo, área y responsable en la ficha, luego otro diálogo para elegir Caja | Baja | Preseleccionar Caja si solo hay un responsable |

### Hallazgos de Caja y envío a Producción

| # | Área | Hallazgo | Gravedad | Ajuste propuesto |
|---|---|---|---|---|
| 16 | Formularios | En "Gestionar pagos", el campo "Código de facturación" no tiene nombre accesible ni ejemplo de formato; al elegir estado aparece "Guarda el código antes de registrar el pago" y luego guarda todo en un clic | Media | Etiqueta asociada (`for`/`aria-label`), placeholder con formato, y un solo paso claro |
| 17 | Flujo | "Asignar Producción" vuelve a pedir el responsable de DTF aunque ya se asignó al configurar el archivo | Media | Preseleccionar el responsable ya guardado en el archivo |
| 18 | UI | Botón "Enviar a Producción" duplicado en el aviso "Siguiente acción" y en el pie del detalle | Baja | Un solo botón principal |
| 19 | Contadores | En Caja, la fila de métricas muestra valores y etiquetas que cuesta emparejar (p. ej. "Mis órdenes" con insignia 2 para una sola orden) | Media | Revisar el cálculo y la maquetación de las insignias |
| 20 | Voucher | "Cargando voucher…" tarda varios segundos en el detalle de Caja y del diseñador | Baja | Esqueleto o miniatura en caché |

### Hallazgos de Producción y Terminación

| # | Área | Hallazgo | Gravedad | Ajuste propuesto |
|---|---|---|---|---|
| 21 | Copy | Faltan tildes en la vista de producción: "terminacion", "area", "produccion", "cambio de En produccion a En terminacion" | Media | Revisar textos y centralizar copy (i18n) con lint de ortografía |
| 22 | Avisos | Al pasar a terminación el aviso se titula "Orden lista para entrega", engañoso porque aún no está completada | Media | Título coherente con el estado: "Orden en terminación" |
| 23 | Datos | La tarjeta del productor muestra "Asignado: Sin asignar" aunque el archivo tiene responsable | Media | Mostrar el responsable de su área o renombrar el campo |
| 24 | UI | El enlace "Descargar" tiene href `supabase://order-docs/...` (esquema interno), no una URL utilizable sin JS | Baja | URL firmada o botón con acción explícita |
| 25 | Copy | En el diálogo "Finalizar orden" el texto se corta ("completar el de esta orden", "a estado .") porque parte va en elementos resaltados | Baja | Revisar la composición de la frase |
| 26 | Flujo | Al confirmar "completar" aparece otro diálogo para asignar Entrega sin indicar que es un paso obligatorio siguiente | Baja | Anunciar el siguiente paso en la confirmación |
| 27 | Mensajes | Los avisos de estado usan "cambio" (sin tilde) y no incluyen quién lo hizo | Baja | Incluir actor y corregir ortografía |

### Hallazgos de Entrega

| # | Área | Hallazgo | Gravedad | Ajuste propuesto |
|---|---|---|---|---|
| 28 | Datos / fechas | La fecha de entrega se guardó como 20/12/2026 y Entrega la muestra como "19 dic 2026, 9:00 p. m." (y la lista como 19 dic). Una fecha sin hora se convierte desde UTC a la zona local y se corre un día | **Alta** | Tratar `delivery_date` como fecha civil (texto `YYYY-MM-DD`), sin pasar por `new Date()`; test con zonas UTC-12 a UTC+14; revisar todas las vistas y los avisos de vencimiento |
| 29 | Copy | El encabezado de Entrega dice "Domingo, 13 De Diciembre De 2026" (mayúsculas en "De"); otros paneles lo muestran en minúscula | Baja | Una sola función de formato de fecha en español |
| 30 | Etiquetas | El voucher del pedido se rotula "Brochure" en el detalle de Entrega | Media | Rotular "Voucher" como en Caja y Diseño |
| 31 | Copy | "Órdenes de en…" truncado en el encabezado de la bandeja ("Órdenes de entrega" se corta); aviso con "cambio" sin tilde | Baja | Revisar el ancho del título y la ortografía |

Resultado final del recorrido en staging: una orden completó **Diseño → Caja → Producción → Terminación → Completada → Entregada** con 4 roles en sesiones separadas, sin errores de servidor tras corregir las dos brechas del baseline (E1 y E2).

Resultado del recorrido Diseño → Caja → Producción en staging: el cambio de estado entre sesiones distintas se refleja correctamente, el pago bloquea la autorización hasta registrarse y cada rol ve un mensaje de siguiente acción adecuado.

Puntos positivos a conservar: guardado automático de archivos con estado visible; estados "Guardado / Cambios sin guardar"; mensaje de qué falta en el formulario de nueva orden; timeline de 6 etapas claro; confirmación explícita al enviar a Caja.

## Estado de las correcciones de prioridad alta (2026-12-13)

| # | Hallazgo | Estado | Qué se cambió | Verificación |
|---|---|---|---|---|
| 28 | Fecha de entrega corrida un día | **Corregido** | `toDisplayDate` en `src/utils/constants.js` trata `YYYY-MM-DD` como fecha de calendario (hora local); `formatDate` y la vista de Entrega la usan | Test `civil-date-format` en 5 zonas (Honolulu, Santo Domingo, São Paulo, UTC, Kiritimati); en staging la orden pasó de "19 dic" a "20 dic" |
| 1 | Un 500 se mostraba como "verifica el formato del voucher" | **Corregido** (flujo crear orden) | Un error 5xx o técnico ya no culpa al archivo; mensaje claro + código de referencia | Test `user-facing-error`; creación de orden verificada en staging |
| 2 | Mensajes técnicos de Postgres visibles | **Corregido en crear orden**; resto pendiente | Nuevo `src/utils/userFacingError.js` (`toUserMessage`); conserva los mensajes de negocio en español | Test `user-facing-error` (5 casos) |
| 4 | Pie del detalle ocupaba ~70 % del drawer a ≤ 760 px | **Corregido** | En columna, `flex: 1 1 220px` de la nota era altura; ahora `flex: 0 0 auto` (`page-designer.css`) | Medido en staging a 708 px: pie 89 px (antes ~290), contenido 371 px (antes ~130) |

**Hallazgo #2 ampliado (2026-12-13):** `toUserMessage` se aplicó a 41 puntos más que mostraban `error.message` crudo en pantalla: `pages-seller.jsx` (13), `AdminManageFilesModal.jsx` (6), `page-designer.jsx` (6), `page-quote.jsx` (4), `KPIAlertsPanel.jsx` (2), `dashboard.jsx` (2) y un punto en cada uno de `DesignerProfileModule`, `ProductionProfileModule`, `QuoteProfileModule`, `SellerProfileModule`, `KPIProductionIntelligence`, `AdminAdvancedActionModal`, `CreateClientModal`, `useOrderParticipation` y `useSecureFileUrl`. No se tocaron los `console.warn` (son registros, no texto al usuario) ni las comprobaciones lógicas como `message.includes("ORDER_STALE")`.

Seguimiento (no incluido para no ampliar el alcance sin avisar):
- Revisar si otros drawers con pie en columna (producción, Caja) tienen el mismo `flex-basis`.
- Revisar `src/utils/authFeedback.js`, `adminApi.js`, `adminOrderCommands.js` y `clients.js`, que componen mensajes con `error.message` en capas intermedias y no se modificaron.
- Sesión de staging: tras ~1 h la sesión de Caja devolvió 401 y volvió al login; confirmar si es la expiración normal del token o un problema de renovación.

Pruebas: suite completa tras la primera tanda, 2065 de 2072 pasan; las 7 que fallan ya fallaban en `HEAD` (`delivery-confirmation-migration`, `delivery-profile-module`, `delivery-unified-workbench`, `quote-credit-settlement-no-receipt-migration` ×3, `quote-production-partial-resolution-migration`). Tras la segunda tanda, las áreas afectadas: 864 de 868 pasan, con solo las 4 fallas previas de migraciones. ESLint: 0 errores.

## C. Pendientes para completar el flujo

1. Iniciar sesión como `quote` (Caja): registrar pago o cotización y pasar a producción.
2. Iniciar sesión como `dtf_producer`: producir y enviar a terminación.
3. Completar y entregar con `delivery`.
4. Pasar por Admin y KPIs para comprobar tableros.
5. Revisar accesibilidad (foco, teclado, contraste) y rendimiento con el build de producción.
