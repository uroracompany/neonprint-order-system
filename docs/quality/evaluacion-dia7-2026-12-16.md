# Evaluación día 7: congelamiento y puesta en marcha (2026-12-16)

## Correcciones

| # | Módulo | Problema | Corrección | Verificación |
|---|---|---|---|---|
| F1-16 | Diseño y Caja | En tablet horizontal (1024×768) las cuatro métricas iban en 2×2 y, con los filtros, ocupaban toda la pantalla: no se veía ninguna orden | Hasta 700 px las métricas van en una sola fila compacta. Por debajo de 900 px se ocultan los íconos | En vivo en Caja a 1366, 1024 y 768 px y en Diseño a 768 px: la lista de órdenes queda a la vista |
| F1-13 | Caja | El voucher quedaba debajo del pliegue | Ya no se reproduce: el detalle pone el voucher en la columna derecha, arriba | En vivo |
| F3-05 | Entrega | El detalle abierto no reflejaba cambios de otras personas (por ejemplo, Caja completando un pago) | El detalle sigue los cambios remotos. El formulario de registro ya no se reinicia por una copia nueva de la orden, solo si cambia la confirmación guardada | En vivo: un cambio en la orden se vio en el detalle abierto sin recargar |
| F7-01 | Base de datos | 21 funciones de indicadores se podían ejecutar sin sesión (igual rechazaban, pero dentro de la función) | Migración `20261216200000_revoke_anon_kpi_execute.sql`: solo usuarios con sesión y el servidor. Únicamente cambia permisos | Staging: 0 funciones ejecutables sin sesión; un administrador sigue consultando; sin sesión se rechaza antes de entrar |
| — | Repositorio | 7 pruebas fallaban solo en Windows por los saltos de línea | `.gitattributes` con LF para todos los archivos de texto (el repositorio ya estaba en LF) | Sin cambios falsos en `git status` |

## Revisión de producción (solo lectura)

- **Cuentas:** 22 cuentas con rol activo en cada puesto; 4 nunca iniciaron sesión.
- **Seguridad:** RLS en todas las tablas; solo 2 funciones de privilegio elevado son ejecutables sin sesión, y para un anónimo devuelven nulo. La protección de contraseñas filtradas está **desactivada** (la activa el dueño).
- **Alertas del navegador:** 0 equipos suscritos.
- **Tareas programadas:** 6 activas. Una de ellas borra definitivamente las órdenes entregadas, canceladas o archivadas con más de 3 meses (decisión D2).
- **Vercel:** plan Hobby (decisión D1).

## Pendientes y decisiones

Están en `docs/puesta-en-marcha.md`: cinco decisiones del dueño (D1–D5), la configuración, la preparación de personas y equipos, el día del cambio, el plan si algo sale mal y el congelamiento.
