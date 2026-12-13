# Plan draft: resolver hallazgos de rendimiento en Diseñador

- **PLAN_ID:** `20261206-designer-performance-optimization`
- **TASK_ID:** `20261206-215504-designer-optimization-plan`
- **STATUS:** DRAFT
- **Solicitud original:** “Ahora teniendo esto encuenta haz la planeacion para resolver todo esto no edites nada solo planea”.
- **Baseline commit:** `b3e82ee094fe03dc4ff6a88b3e7d498796d36027`
- **Análisis:** [`analysis.md`](../runs/20261206-215504-designer-optimization-plan/analysis.md)
- **Auditoría de referencia:** [`analysis.md`](../runs/20261206-213235-designer-audit/analysis.md)
- **Worktree:** ampliamente modificado antes de este run; revalidar todo en cualquier futura ejecución y preservar cambios preexistentes.

## Objetivo

Resolver los problemas de Diseñador que se confirmen con datos medibles, reduciendo transferencia, consultas repetidas, procesamiento cliente y costo de mantenimiento, sin alterar funciones, filtros, orden de flujo, acceso, datos visibles por rol ni UX sin aprobación. Este plan no autoriza implementación.

## Archivos potencialmente involucrados

Sólo tras confirmar cada problema y revalidar en un run de ejecución nuevo:

- `src/pages/page-designer.jsx`
- `src/hooks/useOrderParticipation.js`
- `src/hooks/useOrderReturnHandoffs.js`
- `src/hooks/useNotifications.js`, `src/hooks/useBrowserPush.js`
- `src/components/NotificationCenter.jsx`
- `src/components/orders/DesignerEditOrderModal.jsx`
- `src/components/ui/ClientCombobox.jsx`
- `src/utils/clients.js`, `src/utils/realtimeCoordinator.js`
- Pruebas existentes relevantes; migración SQL/RPC nueva sólo si hace falta y luego de revisión de autorización.

No se deben tocar todos estos archivos por defecto. No modificar código, tests, configuración, estilos o migraciones en esta etapa.

## Fase 0 — Revalidar y medir antes de elegir soluciones

1. Crear un run de implementación separado y registrar el estado completo del worktree/baseline.
2. Leer nuevamente contexto, este plan, su revisión y fuentes canónicas actuales.
3. Medir datos de prueba o lecturas autorizadas: cantidad de órdenes, archivos por orden, clientes, handoffs y eventos de timeline.
4. Capturar para carga inicial, apertura de detalle y ráfaga Realtime: número de requests, duración, filas/bytes, consultas duplicadas, render commits y costo de RPC/SQL.
5. Confirmar límite efectivo de filas de Supabase con configuración aprobada de sólo lectura; no inferirlo de `supabase/config.toml` local.
6. Registrar dataset, entorno, navegador/dispositivo, commit y resultados en `performance-baseline.md`. Usar el mismo dataset/entorno para comparar el resultado.
7. Eliminar del alcance todo hallazgo que ya no exista o no muestre costo; no sustituirlo por limpieza estética.

No establecer umbrales absolutos sin baseline. El beneficio se determina comparando el costo corregido sobre los mismos datos, con equivalencia funcional.

## Fase 1 — Prioridad alta: órdenes, timeline y sincronización

### A. Consulta del listado de órdenes

- Inventariar consumidores de cada campo de `DESIGNER_ORDER_SELECT`, incluidos tabla, tarjetas, previews, contadores, filtros y modal.
- Si el tamaño o límite confirma el riesgo, diseñar paginación remota con orden estable y filtros equivalentes; mantener el control visual de páginas actual.
- Separar selecciones de lista y detalle sólo si los consumidores permiten evitar relaciones de archivos en todas las páginas sin perder previews/indicadores.
- Definir estrategia de conteos globales y de filtros para las cuatro métricas, búsqueda textual, tipo, estado, cliente, archivo y canceladas/devueltas.
- Conservar carga completa navegable; no aceptar truncamiento silencioso ni contar sólo la página actual donde hoy se cuenta toda la bandeja.

### B. Realtime del listado

- Trazar si el fetch directo al montar coincide con la reconciliación inicial del coordinador. Si la duplicación no se reproduce, no cambiar esa ruta.
- Si se confirma, coordinar una sola carga inicial manteniendo reconciliación al volver online/visible y en reconexiones.
- Para eventos posteriores, actualizar/invalidate sólo el registro, la página/orden seleccionada y métricas afectadas cuando sea seguro; no descargar todo el conjunto en cada evento.
- Preservar el coordinador que ya agrupa eventos; evitar añadir debounce duplicado sin una necesidad medida.

### C. Historial de participación

- Medir la RPC con órdenes de historial corto y largo y revisar su plan SQL.
- Si el costo crece por lecturas internas repetidas, sustituir lookups por fila de perfil/área por consultas set-based/joins o agregación equivalente.
- Agrupar eventos de `order_events`, `order_production_files` y `order_production_assignments` por orden. Si hay una solicitud en curso, ejecutar como máximo una recarga trailing para la ráfaga nueva, sin perder el cambio final.
- Preservar todos los eventos, orden cronológico, labels, nombres, estados de carga/error, cancelación de respuestas obsoletas, autorización de la función y grants.

## Fase 2 — Prioridad media: trabajo cliente y consultas auxiliares

1. **Mapa/estado local:** cambiar la reconstrucción acumulativa de `previousOrdersRef` por una pasada; consolidar updates de `editedOrders`; evitar `orderFiles`/`orderPreviews` duplicados como estado cuando puedan derivarse del snapshot sin aumentar el costo; consolidar conteos en una sola pasada si el profiler lo justifica.
2. **Perfiles:** evitar recargar nombres si los IDs de vendedores/creadores no cambian.
3. **Callback de búsqueda:** estabilizar el callback inline de `DesignerEditOrderModal`; conservar debounce 180 ms, límite de 20 y protección contra resultados obsoletos.
4. **Catálogos:** compartir materiales/terminaciones ya cargados y retirar la solicitud duplicada del detalle. Verificar el flujo de creación/edición antes de cambiar el momento de carga.
5. **Clientes:** medir cardinalidad y costo del directorio. Mantener acceso a cualquier cliente en filtros/selección. Sólo cambiar a búsqueda remota/paginada si se preserva el contrato; solicitar decisión del usuario si el control visible o su interacción tuviera que cambiar.
6. **Handoffs:** limitar proyección a campos consumidos, evitar `refresh` por eventos que no correspondan a cashier/recipient y separar historial por orden sólo si los consumidores mantienen el mismo comportamiento. No alterar permisos/Realtime sin revisar RLS.
7. **Errores handoffs:** devolver/renderizar error distinguible de lista vacía y cubrir tanto éxito como fallo.

## Fase 3 — Prioridad media-baja: notificaciones y push

- Medir las lecturas iniciales de notificaciones activas/archivadas y preferencia de sonido, y las solicitudes del hook push por navegación.
- Cargar notificaciones archivadas bajo demanda si no se requieren para la vista inicial.
- Revisar si ya existe RPC bulk autenticada para marcar todas; si no existe, no emitir cientos de RPC por fila: diseñar una sola operación atómica sólo si el volumen demuestra beneficio. Cualquier cambio SQL/RPC requiere revisar `auth.uid()`, visibilidad de usuario, grants y Security Auditor.
- Reducir sincronizaciones push repetidas sólo si la traza demuestra que se repiten y sin cambiar consentimiento/preferencia.
- Cambiar animación del toast de intervalo React (50 ms, máximo tres) a CSS únicamente si profiler/UX confirma beneficio; preservar temporización, accesibilidad y reducción de movimiento.

## Fase 4 — Prioridad baja: mantenibilidad

- Limpiar estado constante, ramas inalcanzables y efecto vacío en cambio pequeño y separado.
- Extraer `OrderDetailModal`, hooks o subcomponentes sólo en fronteras funcionales reales y si facilita pruebas o reduce renders observados.
- No realizar una reescritura completa, migración global a React Query, nueva abstracción o cambio de dependencias por la extensión del archivo solamente.

## Criterios de aceptación

- Captura antes/después con misma base de prueba y entorno; reportar requests, filas/bytes, duración, commits/render y costo SQL observado, sin afirmar métricas no medidas.
- Listado permite recorrer todas las órdenes y conserva el orden estable; filtros, búsqueda y conteos representan el conjunto completo.
- La paginación, los cambios Realtime, reconexión y visibilidad no pierden órdenes ni muestran resultados obsoletos.
- El detalle conserva el timeline completo y cronológico, sin alterar autorización.
- Handoff muestra error ante fallo; no presenta fallo como colección vacía; conserva estados de entrada/confirmación.
- Clientes y catálogos mantienen el comportamiento de selección y búsqueda; ningún cambio visible ocurre sin aprobación.
- Notificaciones/push conservan consentimiento, límites y acciones; ningún secreto se agrega al frontend.
- No se amplían roles, acceso, estados de flujo ni reglas de pago.
- Lint focalizado, pruebas focalizadas (caso feliz, borde y fallo), build y `security:check` pasan; no hay regresión de tests relacionados.
- El diff contiene únicamente cambios aprobados y propios; el reviewer compara solicitud, plan, mediciones y diff completo.

### Pruebas requeridas por área

- **Órdenes:** dataset mayor a una página, límite exacto, última página vacía tras filtro, múltiples archivos, filtros combinados, métricas globales y cambio de orden dentro/fuera de la página visible.
- **Realtime:** insert/update/archive/return, ráfagas multi-tabla, reconexión y regreso a visibilidad.
- **Timeline:** historial corto/largo, cambios simultáneos de las tres tablas, respuesta fallida y carrera entre IDs.
- **Clientes/catálogos:** lista grande, cliente no precargado, selección persistente, búsqueda vacía/error y no repetición de catálogos.
- **Handoffs:** cashier y recipient, evento ajeno, historial vacío y error.
- **Notificaciones:** 0, 1 y máximo actual de no leídas; éxito/fallo al marcar todas; preferencia push desactivada/consentida.

## Riesgos y gates

- La paginación remota puede cambiar filtros y contadores: no codificar antes de inventariar el contrato actual.
- El límite de clientes completo puede ser funcional; no retirar ese comportamiento silenciosamente.
- Eventos de órdenes fuera de la página también pueden alterar conteos/orden; definir reconciliación consistente antes de implementar.
- Cualquier modificación de SQL/RPC/RLS/Realtime/roles requiere Security Auditor y revalidación de autorizaciones. No aplicar migraciones remotas.
- Cualquier cambio visual de paginación/filtros/toasts requiere Visual QA; pedir aprobación si altera UX.
- No usar credenciales de producción, writes externos ni datos productivos sin autorización explícita.
- Preservar archivos locales preexistentes; no resetear/stashear/revertir ni incluirlos en el diff.
- **Playwright:** `NOT REQUIRED`, salvo petición explícita posterior o requisito surgido en la ejecución y aprobado conforme al workflow.
- **Food Taster:** obligatorio tras Tester y especialistas.
- **Reviewer:** obligatorio antes de presentar la ejecución como terminada.

## Aprobación y ejecución

Este plan es sólo propuesta. Un veredicto `READY FOR EXECUTION` del Plan Reviewer no es aprobación del usuario. La ejecución requiere una instrucción explícita posterior, un run nuevo y revalidación de todos los hallazgos contra el worktree de ese momento.
