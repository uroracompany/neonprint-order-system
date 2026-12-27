# ADR 0021: Los apartados de Administración dicen lo mismo

- Estado: vigente
- Fecha: 2026-12-27

## Contexto

Inicio, Cobros, Clientes, Equipo, Taller y Analítica suman los mismos datos con funciones distintas. Una revisión de cada número contra la base encontró que no siempre coincidían: Inicio contaba órdenes canceladas y Analítica no; un domingo con cinco órdenes y RD$ 10 devueltos desaparecía de las gráficas; el mismo monto salía escrito de tres formas; el promedio se comparaba con el mes anterior completo en un apartado y hasta la misma fecha en otro; y una orden autorizada por Caja que nadie había enviado a Producción no le esperaba a nadie.

## Decisión

- **Una sola regla para cada número.** Lo cancelado no cuenta. Un cliente es nuevo cuando pide o compra por primera vez. El mes en curso se compara con los mismos días del anterior. Lo que ya se entregó se lee del historial, que no se borra.
- **Lo que pasó se escribe exacto** (`formatMoney`). Solo se redondea lo que es una estimación: proyecciones, promedios y la parte de una factura con varias áreas.
- **Con poco tiempo no se juzga.** Hasta tener 60 días de órdenes no se dice quién es nuevo; hasta tener 14 días de facturas no se dice si la ganancia va bien ni se abre "¿Y si…?". Los gastos fijos cuentan desde el primer día con facturas.
- **Lo que no tiene dueño se dice.** El trabajo sin impresora o sin persona, los créditos sin monto y lo que hicieron otras áreas salen escritos, para que las partes sumen el total.
- **A un cliente se le escribe a su teléfono de hoy**, no al que quedó copiado en la factura.
- `supabase/tests/admin_numbers_agree.sql` compara los apartados entre sí con los datos que haya. Solo lee. Se ejecuta en staging o en una copia al cambiar cualquiera de estas funciones.

## Consecuencias

- Dos migraciones, `20261227234500_admin_numbers_agree.sql` y `20261227235500_team_waiting_to_send.sql`, van antes que el código. Solo cambian consultas, no borran nada, y su regreso está en `supabase/rollback/`.
- Una regla nueva se cambia en todas las funciones que la usan; la prueba falla si falta una.

## Alternativas

- Una sola función para todos los apartados: cada pantalla pediría mucho más de lo que muestra.
- Guardar los totales ya sumados: serían otra copia que también puede dejar de coincidir.
