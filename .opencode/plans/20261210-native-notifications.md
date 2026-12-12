# Plan: Notificaciones de escritorio en NeonPrint

- **Plan ID:** `20261210-native-notifications-map`
- **Solicitud original:** Mapear funciones importantes de notificaciones push nativas para NeonPrint, empezando por avisos de órdenes nuevas y devueltas en Diseño; las alertas deben llegar a la computadora y mantener la información y el sonido acordados.
- **Commit base:** `b3e82ee094fe03dc4ff6a88b3e7d498796d36027`
- **Estado:** `DRAFT`
- **Alcance operativo:** planificación solamente; no se implementa código.
- **Compatibilidad objetivo:** Windows y macOS; concretar en implementación los navegadores de escritorio que el equipo usa y validar Web Push en ambos sistemas.

## Objetivo

Permitir que cada diseñador asignado reciba en el escritorio el mismo aviso de NeonPrint cuando una orden nueva entra a Diseño o una orden vuelve a Diseño, aunque la app esté en segundo plano. Al hacer clic, debe abrir esa orden específica. El centro de notificaciones de NeonPrint seguirá mostrando y conservando los avisos.

## Decisiones acordadas

- El piloto cubre dos casos: una orden asignada a Diseño y una orden devuelta a Diseño.
- El destinatario es el diseñador asignado a esa orden.
- El título y el mensaje del aviso de escritorio son los mismos que aparecen en NeonPrint.
- Se usa el sonido estándar configurado en cada computadora para ambos casos.
- La alerta de escritorio aparece solo si NeonPrint está en segundo plano; con la app visible queda el aviso dentro de NeonPrint.
- Al pulsar la alerta, NeonPrint abre la orden específica y aplica sus permisos normales.
- El piloto debe funcionar en Windows y macOS.
- El mapa de fases posteriores cubre todos los roles del flujo de órdenes; su matriz es una propuesta candidata, no habilita automáticamente todos los eventos para push.

## Estado actual relevante

- Ya existe suscripción Web Push en `src/hooks/useBrowserPush.js`, despacho en `supabase/functions/browser-push/index.ts` y presentación en `public/service-worker.js` mediante `showNotification`.
- `supabase/migrations/20261204175028_designer_operational_edits_and_browser_push.sql` encola y entrega a las suscripciones activas del usuario de cada fila en `public.notifications`; incluye deduplicación por notificación/dispositivo, reintentos y retirada de suscripciones expiradas.
- El worker actual usa un título fijo, cuerpo genérico o mensaje, destino raíz y no activa audio personalizado. El aviso a la orden requiere transportar la URL de destino.
- Las migraciones locales contienen `designer_assigned` y `returned_to_designer`; el primer caso corresponde a una asignación accionable, no necesariamente a cualquier orden creada por Ventas. Debe revisarse la definición final vigente del trigger antes de implementar. El estado remoto/desplegado no se verificó.
- `src/App.jsx` protege `/designer`; `src/pages/page-designer.jsx` mantiene la orden seleccionada en estado de página. El deep link deberá cargar la orden con la sesión activa y abrir el detalle existente.
- `useNotifications` usa `useBrowserPush`, y el centro de notificaciones ya presenta estados para activo, permiso pendiente, denegado y deshabilitado.
- Existe un riesgo por validar: el push que llega a un dispositivo mientras NeonPrint está visible debe alimentar el aviso dentro de la app sin producir un segundo aviso del sistema. Confirmar el comportamiento permitido en navegadores objetivo antes de asumir que se puede suprimir `showNotification` para todos los casos activos.
- Los hallazgos provienen del worktree e historial de migraciones local, que contienen cambios preexistentes; no se consultó producción ni se verificó el despliegue.

## Mapa candidato para fases posteriores

| Área | Eventos que conviene evaluar | Destinatario candidato |
|---|---|---|
| Ventas | Orden creada; retorno de Diseño externo; cambios críticos de pago o fecha | Vendedor o creador |
| Diseño | Asignación; retorno que requiere corrección | Diseñador asignado |
| Caja/Cotización | Orden lista para cotizar; pago pendiente o confirmado; devolución a Caja | Cajero/cotizador asignado |
| Impresión (`printer`; etapas de Producción y Terminación) | Autorización; área asignada; archivo devuelto; trabajo listo para entrega | Responsable asignado del área de impresión/terminación |
| Entrega | Orden lista; vencimiento; reproceso disponible | Responsable de entrega |
| Administración | Excepciones que requieren intervención | Administradores habilitados; evitar eventos genéricos de alto volumen |

Capacidades comunes candidatas: activar/desactivar por dispositivo, explicar y recuperar permiso denegado, conservar NeonPrint como fuente de verdad, deduplicar eventos, reintentar fallos y respetar reasignaciones y sesiones en varios dispositivos. Antes de habilitar un evento, definir su prioridad, destinatario, texto, acción, condición de envío y volumen esperado.

## Plan de implementación propuesto

1. **Confirmar contratos de datos y eventos.** Inspeccionar la definición SQL más reciente de los productores y trigger de notificaciones; precisar que el evento piloto es asignación a Diseño y retorno a Diseño; validar destinatario, `order_id`, título y mensaje. No asumir que la migración local equivale al estado desplegado.
2. **Validar viabilidad multiplataforma y regla de segundo plano.** Verificar Web Push, permiso, sonido estándar, detección de cliente visible y requisitos de notificación visible en los navegadores del equipo sobre Windows y macOS. Si el navegador no permite cumplir “push solo en segundo plano” sin alerta duplicada, volver con esa limitación antes de cambiar el requisito.
3. **Completar el payload con destino seguro.** Transportar el título y mensaje de la notificación existente, `notificationId` y una URL interna de la orden; limitar el destino a rutas de NeonPrint y validar formato/identidad. No incluir secretos ni ampliar datos más allá del aviso actual.
4. **Abrir la orden desde el service worker.** Al clic, enfocar una ventana de NeonPrint si ya existe o abrir la ruta protegida `/designer` con el identificador de orden; cargarla usando la sesión del usuario y el flujo de autorización existente, y abrir el detalle. Si no existe o el acceso fue revocado, mostrar la lista/centro de notificaciones con un estado entendible.
5. **Evitar el doble aviso.** Cuando el diseñador tiene NeonPrint visible, entregar el aviso por la UI existente; cuando no hay cliente visible, mostrar la alerta OS. Mantener ambos comportamientos consistentes entre Windows y macOS; revisar la regla del browser push user-visible antes de codificar la supresión.
6. **Completar el piloto y verificar.** Probar asignación y devolución para el diseñador correcto; permiso pendiente/denegado, push desactivado, suscripción expirada, varios dispositivos, evento duplicado, orden reasignada, clic con sesión válida y acceso revocado; validar Windows y macOS con navegadores compatibles.
7. **Extender el mapa, por etapas.** Validar la matriz candidata con los responsables del negocio y habilitar después solo eventos que requieran acción, rol destinatario claro y volumen razonable. Cada rol se integra sobre la misma fila durable de notificación y sus preferencias de dispositivo.

## Archivos que probablemente cambien al implementar

- `src/hooks/useBrowserPush.js`
- `src/hooks/useNotifications.js`
- `src/components/NotificationCenter.jsx`
- `src/pages/page-designer.jsx`
- `public/service-worker.js`
- `supabase/functions/browser-push/index.ts`
- Una migración nueva para completar o corregir el contrato de eventos del piloto, solo si la definición vigente lo requiere.
- Pruebas de contrato para Web Push, service worker, destinatario/eventos de Diseño y navegación al detalle.

El plan no solicita cambiar datos de producción, desplegar, aplicar migraciones remotas ni ampliar permisos RLS.

## Criterios de aceptación

- En Windows y macOS, un evento de asignación a Diseño y uno de devolución producen aviso al diseñador asignado cuando NeonPrint está en segundo plano y el navegador tiene permiso y suscripción activa.
- El aviso de escritorio conserva exactamente el título y mensaje de la fila de notificación de NeonPrint y usa el sonido estándar del sistema.
- Con NeonPrint visible, aparece el aviso interno y no se produce un aviso OS duplicado, siempre que el comportamiento sea viable según el navegador acordado.
- El clic abre la orden correcta dentro de `/designer`; ninguna ruta o identificador de push concede acceso por sí mismo.
- Sin permiso o suscripción, la notificación interna sigue disponible y el control existente explica cómo activar o recuperar push.
- Entrega repetida no crea avisos OS duplicados por la misma notificación/dispositivo; errores, suscripciones vencidas y reasignaciones se manejan sin exponer credenciales.
- El mapa de fases posteriores cubre todos los roles y distingue los eventos candidatos del piloto implementado.

## Riesgos y cuestiones de ejecución

- La compatibilidad exacta de permisos, servicio en segundo plano, presentación y sonido depende del navegador y sistema operativo; se debe probar con navegadores definidos antes de aceptar la cobertura.
- Suprimir un aviso OS al recibir push en una ventana visible puede entrar en tensión con requisitos de Web Push de notificación visible; el paso 2 es una compuerta de viabilidad.
- El historial de migraciones local puede diferir de producción. No consultar ni cambiar producción dentro de este plan.
- Hay cambios no relacionados en el worktree. Antes de una futura implementación, registrar un baseline nuevo y preservar todo cambio ajeno.

## Especialistas requeridos en ejecución

- **Security Auditor:** cambio de Edge Function, payload con ruta de orden y revisión de autorización/privacidad.
- **Visual QA:** si se cambia la interfaz de permisos, preferencias o centro de notificaciones.
- **Tester / Food Taster / Reviewer:** pruebas de evento, permisos, destinos, no duplicación, Windows y macOS; revisión independiente del diff.
- **Playwright:** no requerido salvo petición explícita posterior.

## Supuestos y límites

- “Orden nueva para Diseño” significa una nueva asignación al diseñador, según `designer_assigned`; no se considera que toda orden recién creada deba notificarse a todo el rol Diseño.
- El aviso OS es un canal complementario; NeonPrint conserva el historial, leído/archivado y las notificaciones en tiempo real.
- Fallback del clic sin acceso: ir a `/designer` y dejar que la app aplique su autorización.
- Estado del despliegue actual y lista exacta de navegadores de los usuarios: no verificados; confirmar durante el paso 2.



