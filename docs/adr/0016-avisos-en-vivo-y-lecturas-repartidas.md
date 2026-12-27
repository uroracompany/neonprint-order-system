# ADR 0016 — Los avisos en vivo llegan solo a quien le toca, y las pantallas no leen todas a la vez

## Contexto

La prueba del 26 de diciembre, con unas 15 ventanas abiertas en staging, atascó el sistema: las lecturas pasaron de 0,2 a 10-60 segundos, algunas acciones vencían y varias personas salían al login. Las causas:

- Cada cambio de una orden hacía que **todas** las ventanas volvieran a leer **todo** en el mismo instante. Un solo cambio, con 6 ventanas, eran 17 lecturas y casi un segundo de trabajo de la base.
- Había dos canales por ventana. El segundo escuchaba las tablas (`postgres_changes`) y la base comprobaba los permisos de cada suscriptor en cada cambio. Además, en DTF, Digital, Diseño, Caja y Semi-administración ese canal nunca se conectaba, porque pedía una tabla que no se publica.
- Las reglas para leer preguntaban quién es la persona una vez por fila: con 1.500 órdenes, hasta 640 ms por lista.
- Si volver a comprobar el perfil tardaba más de 10 segundos, la persona salía al login.

## Decisión

1. **Un solo canal por ventana, privado, de la persona** (`orders:user:<id>`). La base avisa a quien trabaja con esa orden, a Administración y a Semi-administración; dice cuál cambió, nunca qué. Por el mismo canal llega lo que es solo suyo: notificaciones, asignaciones, cambios por revisar, devoluciones y su perfil. **Ninguna pantalla escucha tablas.**
2. **Se lee una vez por acción y sin coincidir:** la pantalla espera un momento distinto en cada ventana (de 0,25 a 0,75 s) y, si siguen llegando cambios, lee como mucho cada 4 segundos (los números del negocio, cada 30). El último cambio nunca se pierde. Una pantalla oculta espera a que la miren.
3. **Se lee solo la orden que cambió** cuando se sabe cuál es. Lo que casi nunca cambia (el interruptor de facturas, el área, las impresoras) no se vuelve a leer.
4. **Si el canal se cae**, se lee cada minuto mientras vuelve, y todo al reconectar. Al abrir la página, la lectura de repaso espera de 15 a 30 segundos, para no coincidir con las demás que se abren a esa hora.
5. **Las reglas para leer averiguan quién pregunta una vez por consulta**, no por fila.
6. **La lentitud no saca a nadie:** el perfil se intenta tres veces, y quien ya trabajaba sigue con el que tenía. Lo que puede hacer lo decide la base.

## Consecuencias

Un cambio de otra persona se ve en menos de un segundo si es el primero, y en unos 4 si hay muchos seguidos. Lo propio se ve al instante, como antes. Una tabla nueva cuyos cambios deban verse en vivo necesita su aviso en la base. Las tablas siguen publicadas para las ventanas que tengan abierta la versión anterior.

Las migraciones `20261227010000_live_changes_and_fast_reads.sql` y `20261227020000_live_personal_changes.sql` van antes que el código y tienen su regreso en `supabase/rollback/`. Prueba: `supabase/tests/live_changes_and_fast_reads.sql`.

## Alternativas

Contratar un servidor mayor sin corregir esto habría aplazado el problema: el trabajo crecía con las ventanas y con las órdenes a la vez. Publicar la tabla que faltaba habría arreglado el canal y duplicado la carga. Leer cada cierto tiempo, sin avisos, es más simple, pero los cambios tardarían.
