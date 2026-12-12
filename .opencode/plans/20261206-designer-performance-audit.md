# Plan draft: auditoría y optimización del apartado Diseñador

- **PLAN_ID:** `20261206-designer-performance-audit`
- **TASK_ID:** `20261206-213235-designer-audit`
- **STATUS:** DRAFT
- **Solicitud original:** “Auditoría técnica y optimización del apartado Diseñador”; realizar primero inspección exhaustiva, identificar problemas reales y presentar un plan priorizado; no modificar archivos ni implementar optimizaciones durante la primera fase; esperar aprobación explícita.
- **Baseline commit:** `b3e82ee`
- **Evidencia de análisis:** [`analysis.md`](../runs/20261206-213235-designer-audit/analysis.md)
- **Estado inicial del worktree:** registrado en [`manifest.md`](../runs/20261206-213235-designer-audit/manifest.md); ya estaba ampliamente modificado.

## Objetivo

Mejorar carga, interacciones, consumo de recursos y mantenibilidad de Diseñador sólo donde la medición confirme un problema. Conservar datos completos, permisos, filtros, orden de flujo, interfaz y consistencia Realtime. Este documento no autoriza la ejecución.

## Archivos potencialmente afectados (sujetos a revalidación)

- `src/pages/page-designer.jsx`
- `src/hooks/useOrderParticipation.js`
- `src/hooks/useOrderReturnHandoffs.js`
- `src/hooks/useNotifications.js`
- `src/hooks/useBrowserPush.js`
- `src/components/NotificationCenter.jsx`
- `src/components/orders/DesignerEditOrderModal.jsx`
- `src/components/ui/ClientCombobox.jsx`
- `src/utils/clients.js`
- `src/utils/realtimeCoordinator.js`
- Migraciones SQL/RPC sólo si la solución medida requiere cambio de servidor; determinar archivo nuevo al ejecutar.
- Pruebas enfocadas existentes para los componentes/hooks/RPC tocados.

No se deben editar todos estos archivos por defecto. El Coder deberá limitar el diff a hallazgos aprobados que superen la medición.

## Alcance excluido

- Cambios de reglas comerciales, permisos, roles, RLS o contenido de datos no solicitados.
- Cambios visuales o de comportamiento que no sean necesarios para una optimización demostrada.
- Añadir dependencias, migrar la sección entera a React Query o dividir el módulo de forma masiva.
- Cambios de configuración Supabase, operaciones remotas, migraciones de producción, purgas o writes externos.
- Modificar artefactos, cambios locales preexistentes o archivos fuera del alcance aprobado.
- Playwright, salvo petición explícita posterior o requisito justificado por el análisis de ejecución.

## Fases de ejecución propuestas

### 1. Revalidación y medición

1. Crear un run de ejecución nuevo; registrar `git status --short` y baseline actual.
2. Volver a leer el contexto de negocio, este plan, su revisión y las fuentes actuales.
3. Medir filas/bytes/latencia de la consulta de órdenes; confirmar `max_rows` desplegado y tamaños de clientes, archivos e historial.
4. Capturar llamadas iniciales y por Realtime; perfilar renders por notificación y por snapshot; cronometrar el RPC de timeline.
5. Si un hallazgo no es medible o ya no existe, excluirlo sin reemplazarlo por refactorización estética.

### 2. Resolver en prioridad

1. **Órdenes:** si se confirma crecimiento o payload significativo, introducir paginación remota y separar metadata de archivos según los consumidores. Definir explícitamente cómo se conservan búsqueda, filtros, contadores, orden y cambios Realtime; no aceptar truncamiento silencioso.
2. **Timeline:** si domina el detalle, consolidar consultas SQL repetidas y agrupar invalidaciones de las tres tablas por orden. Preservar el conjunto y orden completo de eventos, autorización de la RPC y comportamiento de errores.
3. **Inicialización/Reconciliación:** si la traza confirma lecturas iniciales duplicadas, dejar un solo fetch inicial y conservar la reconciliación por reconexión/visibilidad.
4. **Procesamiento local:** reemplazar la copia acumulativa del mapa por una pasada, reducir estados derivados/render extra y evitar recorrer `orders` varias veces por render cuando esos cálculos se puedan consolidar sin empeorar claridad.
5. **Consultas auxiliares:** estabilizar clave de IDs/callbacks, reutilizar catálogos existentes y evaluar la búsqueda remota de clientes. No sustituir el filtro de cliente completo sin garantizar equivalencia funcional.
6. **Handoffs/notificaciones/toasts:** reducir lecturas irrelevantes y ráfagas, cargar archivo cuando sea necesario y evitar RPC por elemento sólo si hay una operación bulk autorizada/segura. Exponer errores sin presentarlos como colecciones vacías.
7. **Mantenibilidad:** extraer únicamente límites de componente con evidencia en perfil o límites funcionales; la limpieza de código muerto puede ir en cambio independiente y pequeño.

## Criterios de aceptación

- Se mide el estado actual y el nuevo sobre los mismos datos; el reporte registra consultas, bytes/filas, latencias y renders observados, sin inventar umbrales.
- Las órdenes se pueden recorrer completas; búsqueda/filtros/paginación no omiten registros y mantienen el alcance autorizado del diseñador.
- Un evento de orden se refleja correctamente aunque haya varias páginas; reconexión/visibilidad sigue reconciliando datos.
- Abrir el detalle devuelve la línea temporal completa en orden cronológico y mantiene las restricciones de acceso.
- Una ráfaga de cambios de timeline no lanza un RPC por cada evento redundante después de agrupar.
- Los errores de consulta se distinguen de “sin resultados”; las carreras de solicitudes no muestran resultados viejos.
- No se cargan ni exponen datos de otros roles; no se introducen secretos cliente.
- Lint, pruebas focalizadas, build y `security:check` pasan; no hay regresiones en pruebas existentes relacionadas.
- El diff contiene únicamente cambios aprobados, de alcance pequeño, y evidencia actualizada.
- Playwright no se ejecuta salvo que el usuario lo solicite expresamente.

## Riesgos y mitigaciones

- **Paginación altera supuestos de conteo/filtrado:** inventariar consumidores de `orders` y validar filtros por cliente/estado/archivo antes de cambiar el contrato.
- **Eventos Realtime fuera de página:** definir invalidación correcta de páginas afectadas; mantener snapshot y reconciliación de recuperación.
- **SQL/RPC toca autorización:** revisar RLS/`SECURITY DEFINER`, `search_path`, grants, roles permitidos y ejecución de Security Auditor.
- **Directorio de clientes completo puede ser funcional:** medir antes; mantener la selección de cualquier cliente o pedir decisión si el requisito no se puede preservar.
- **Worktree ya modificado:** preservar todo estado preexistente, no resetear/stashear/revertir ni mezclar cambios.
- **Datos de producción no disponibles:** no usar writes externos ni credenciales productivas; usar dataset de prueba autorizado o métricas de lectura aprobadas.

## Revisiones requeridas

- Tester: pruebas relevantes y casos feliz, borde y fallo.
- Security Auditor: requerido si el cambio toca RPC/SQL/RLS, canales Realtime, autorización, acceso o visibilidad de datos.
- Visual QA: sólo ante cambios de UI renderizada.
- Playwright QA: no requerido actualmente.
- Food Taster: siempre después de pruebas/especialistas y antes del Reviewer.
- Reviewer: comparación independiente de solicitud, plan, evidencia y diff final.

**Aprobación:** requiere una instrucción explícita del usuario para ejecutar este plan. Una revisión `READY FOR EXECUTION` no constituye autorización de implementación.
