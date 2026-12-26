# ADR 0014 — Analítica: cada orden deja una línea que no se borra, y el dueño escribe sus gastos

## Contexto

Inicio ([ADR 0012](0012-administracion-para-el-dueno.md)) dice cómo va el mes. El dueño necesita además decidir: cuánto crece, qué le queda, dónde se detiene el trabajo, de quién depende y qué viene. Faltaban dos cosas para contestarlo: la limpieza borra las órdenes cerradas hace más de tres meses, con sus eventos, así que no había con qué comparar un año; y el sistema no sabía de gastos.

## Decisión

1. **Una parte nueva, Analítica**, con cinco vistas: Resumen, Dinero, Operación, Clientes y Proyección, por semana, mes, trimestre o año. Inicio no cambia.
2. **Todo se compara a la misma altura:** el día 16 a las 12 contra el 16 a las 12 del mes anterior. Los días y las horas son los de la imprenta y salen del servidor.
3. **Cada orden deja una línea permanente** en `private.order_history`, con sus pasos por las etapas y sus trabajos de Producción. No tiene precio, descripción ni archivo, y solo la lee esta consulta. La escriben los triggers `trg_z_keep_order_history` y `trg_z_keep_work_history`.
4. **Los gastos los escribe el dueño** (`business_costs`): cuatro fijos del mes y qué parte de la venta se va en materiales. Valen desde ese mes hasta que los cambie. De ahí salen la ganancia y el punto de equilibrio, siempre como estimado.
5. **No se inventa un número.** Cada gráfica dice cuánta historia necesita (`NEEDS`) y cuántos días faltan.
6. **La base de datos suma y la pantalla explica.** `admin_business_analytics` devuelve sumas; las señales, las frases y la proyección son funciones puras del código, con sus pruebas.

## Consecuencias

Solo la lee Administración. No se actualiza sola mientras se mira: se pide al abrirla y al cambiar de periodo. La proyección sigue la tendencia y la época del año, y su margen crece con la distancia: orienta, no promete. Las órdenes que la limpieza borró antes de esta migración no vuelven.

La migración `20261226210000_business_analytics.sql` va antes que el código y tiene su regreso en `supabase/rollback/`, que borra esa memoria y los gastos. Prueba: `supabase/tests/business_analytics.sql`.

## Alternativas

No limpiar nunca las órdenes guardaría años de archivos y datos de clientes para poder contar. Un servicio de estadísticas aparte sacaría los datos del negocio del sistema. Sumar en el navegador obligaría a bajar todas las órdenes.
