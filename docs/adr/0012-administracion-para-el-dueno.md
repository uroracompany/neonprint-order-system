# ADR 0012 — Administración es para el dueño: primero el negocio, después las órdenes

## Contexto

Administración era la pantalla más grande del sistema y mostraba lo mismo que las demás, pero junto: listas, estadísticas por empleado y ocho secciones. Quien la usa es el dueño. Su trabajo es conseguir clientes, mirar cómo va la empresa y decidir; no opera las órdenes. Lo que más le preguntan es en qué va una orden. Con las facturas ([ADR 0009](0009-factura-de-la-orden.md)) el sistema sabe por primera vez cuánto se vende y cuánto se debe.

## Decisión

1. **Inicio habla del negocio**: facturado contra la meta del mes y contra el mes anterior a la misma fecha, cobrado, por cobrar, venta promedio, entregas a tiempo, de dónde viene la venta y qué clientes dejaron de pedir. Lo que necesita cuidado hoy lleva un botón a donde se arregla.
2. **Los números los suma la base de datos** (`admin_business_summary`), en el día de Santo Domingo y solo para un administrador. El navegador no descarga facturas para sumar.
3. **Un buscador siempre a la vista** contesta en qué va una orden con una frase que se puede enviar al cliente.
4. **Seis partes**: Inicio, Órdenes, Clientes, Cobros, Equipo y Taller. Las direcciones anteriores (`?tab=`) siguen sirviendo.
5. **Puede todo sobre una orden, por el camino de siempre**: `admin_order_action_policy` dice qué se puede y `admin_execute_order_command` lo hace, con el motivo en el historial.
6. **No muestra ganancia**, porque el sistema no guardaba gastos (desde el [ADR 0014](0014-analitica-del-negocio.md) sí, y la ganancia está en Analítica). El dinero cuenta desde que se encienden las facturas.

## Consecuencias

La factura guarda quién vendió y qué tipo de trabajo fue, porque la limpieza borra las órdenes viejas y los números del año no pueden cambiar por eso. Los seguimientos y recordatorios de crédito quedan solo en Caja.

Se repara un fallo que ya estaba en producción: bloquear, liberar, cancelar, reabrir o cambiar la prioridad desde Administración fallaba a ratos con `ORDER_PROTECTED_UPDATE`, según la conexión que tocara, porque esos comandos no decían que lo eran (`20261226180000_admin_command_context.sql`). Las dos migraciones van antes que el código. El regreso de la primera está en `supabase/rollback/`; la reparación no se deshace. Pruebas: `supabase/tests/admin_business_summary.sql` y `admin_order_commands.sql`.

## Alternativas

Sumar en el navegador sería lento con un año de facturas y daría números distintos según lo que alcanzó a cargar. Conservar las estadísticas de antes, por cantidad de órdenes, no dice si el negocio crece. Guardar los números del mes ya sumados obligaría a corregirlos con cada pago o anulación.
