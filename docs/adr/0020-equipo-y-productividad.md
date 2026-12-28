# ADR 0020: el equipo se ve por departamento, y lo que hace cada uno se guarda para siempre

Fecha: 2026-12-27. Estado: aceptado.

## Contexto

La dirección quiere saber cuánto hacen sus vendedores, diseñadores, departamentos e impresoras. Equipo era una sola lista de cartas, y
la limpieza borra las órdenes a los tres meses: con ellas se perdía quién vendió, cobró y entregó, lo que se devolvió y lo que
estuvo parado. Sin eso no hay con qué comparar un año.

## Decisión

1. **Equipo tiene dos partes.** Personas: una tabla con una franja por departamento, un buscador y una sola ventana para todo lo
   de alguien. Productividad: todos los departamentos, uno al lado del otro, o uno, por semana, mes, trimestre o año.
2. **Se guarda sin nombres de clientes ni archivos.** `private.order_history` y `order_history_works` suman quién hizo cada paso y lo
   que se repitió; `order_history_stops`, cada parada con su impresora y su motivo. Lo llenan disparadores y sobrevive a la limpieza.
3. **La base de datos suma y el navegador compara.** `admin_team_productivity(desde, hasta, antes)`, solo para administradores;
   `teamProductivityView.js` lo pone en palabras.
4. **El trabajo cuenta para quien lo hizo**, aunque su puesto sea otro o ya no esté en el equipo.
5. **El tiempo es de trabajo:** lunes a sábado, de 8 a 6. Lo que un archivo estuvo parado no cuenta contra la persona. Un día son diez horas.
6. **Siempre hay una gráfica.** Una semana se ve por días. Lo demás, mes a mes; con menos de tres meses guardados, por semanas, y con
   menos de tres semanas, por días. El aro es solo para un total en pocas partes: lo cobrado, lo que salió bien, lo entregado a tiempo y las áreas.
7. **Lo que no se sabe no se inventa.** Con menos de diez se dice cuántos, sin porcentaje; sin un periodo anterior guardado no se compara;
   sin facturas no se habla de dinero.
8. **Lo que genera una impresora es una estimación:** la factura de una orden se reparte en partes iguales entre sus archivos. Se dice en pantalla.

## Consecuencias

- La migración va antes que el código. Lo que se devolvió a Diseño se cuenta desde el 27 de diciembre de 2026, cuando empezó a guardarse.
- Impresoras y personas salen de Analítica > Operación para no decir lo mismo dos veces. `admin_business_analytics` las sigue
  devolviendo, y `admin_list_team_work` sigue existiendo, mientras haya código anterior publicado.
- Los días feriados no se conocen: cuentan como días de trabajo.

## Alternativas

- No borrar las órdenes: guarda datos de clientes sin necesidad y hace crecer la base.
- Una nota por empleado: junta en un número cosas que no se comparan, y castiga a quien hace lo difícil.
- Medir metros impresos: hoy nadie escribe las medidas de todos los archivos.
