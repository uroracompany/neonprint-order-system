# Revisión del plan: Notificaciones de escritorio en NeonPrint

**Plan ID:** `20261210-native-notifications-map`

## VERDICT: READY FOR EXECUTION

Revisé de nuevo el contexto de negocio, la conversación, el análisis, el plan del Planner, la investigación, el plan durable y la revisión anterior. Las dos correcciones solicitadas ya están aplicadas: Windows y macOS constan como confirmados, y la matriz asigna Producción y Terminación a la función canónica `printer` como etapas del flujo.

## Hallazgos de revisión

- **Alcance:** corresponde a las decisiones del usuario: piloto de Diseño con asignación y devolución, notificación in-app más alerta de escritorio, mismo título y mensaje, sonido estándar, clic a la orden, alerta OS solo en segundo plano y mapa de todos los roles.
- **Roles y flujo:** el mapa utiliza los roles canónicos `seller`, `designer`, `quote`, `printer`, `delivery` y `admin`; distingue las etapas de Producción/Terminación dentro de `printer` y no convierte los eventos candidatos de fases posteriores en alcance ya aprobado.
- **Datos y contratos:** `designer_assigned` y `returned_to_designer` se presentan como evidencia de migraciones locales, no como prueba del estado desplegado. El plan requiere revisar la última definición del trigger antes de implementar.
- **Seguridad:** el ID de orden solo sirve para navegación; se mantienen ruta protegida y autorización existente. Se pide auditoría de seguridad por cambios en payload/Edge Function.
- **Segundo plano:** la regla de no duplicar alerta OS con NeonPrint visible queda como compuerta técnica explícita en navegadores Windows/macOS. Si no se puede cumplir, el plan pide volver a producto antes de cambiar el requisito.
- **Verificación:** contempla permisos, destinatario, duplicados, suscripciones expiradas, varios dispositivos, reasignación, acceso revocado y validación visual condicionada a cambios de UI. No correr pruebas es correcto para esta planificación sin cambios de aplicación.

## Nota editorial no bloqueante

En la tabla de fases posteriores, quitar el renglón en blanco antes de `Entrega` para que el Markdown conserve todas las filas dentro de una sola tabla.

El plan queda listo para una solicitud explícita de ejecución. Esta revisión no autoriza implementación ni cambios en producción.
