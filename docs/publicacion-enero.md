# Publicar los rediseños en producción

**Publicado el 2026-12-27:** la base a las 11:41 UTC y el código (PR 67) a las 11:49 UTC. Quedan los pasos 4, 5 y 6, del dueño.

Preparado el 2026-12-27. El PR 67 lleva todo junto: el Login (PR 66) y los rediseños de cada área. Su contenido es el mismo que la rama `staging`.

## Qué se comprobó antes

- La base de producción es igual a la que esperan los cambios: tablas, funciones, permisos y reglas, comparados uno por uno. Solo cambian comentarios y la forma de escribir algunas reglas.
- Las 23 migraciones, de `20261225185000` a `20261227130000`, entran juntas sin errores en una copia con esa estructura y con órdenes de la misma forma. No cambian ninguna orden, archivo ni aviso.
- Las 15 pruebas de `supabase/tests/` pasan sobre esa copia.
- La versión publicada antes funciona con la base ya actualizada. Por eso la base va primero y el código después.
- Los pasos inversos de `supabase/rollback/` corren completos, del último al primero, sin tocar las órdenes.

## Pasos

| # | Qué | Quién | Cómo se comprueba |
|---|---|---|---|
| 1 | Pegar el archivo único de la base de datos en el editor SQL de **producción** y pulsar Run | Dueño | Responde "Listo: 23 cambios aplicados". Si falla, no guarda nada |
| 2 | Revisar la base: 23 migraciones, archivos privados, facturas apagadas, mismas órdenes que antes | Desarrollo | Consultas de solo lectura |
| 3 | Unir el PR 67 en `main`. Vercel publica solo | Desarrollo, con permiso | `post-deploy-health` en verde |
| 4 | Entrar con una cuenta de cada área y abrir una orden que ya existía | Dueño | Sin errores; los archivos y vouchers se ven |
| 5 | En Administración: elegir quién lidera Ploteo, revisar las impresoras y encender **Trabajar con facturas** | Dueño | Diseño ve "Factura" en una orden suya |
| 6 | Una orden real completa, con un archivo grande (más de 40 MB, para probar Cloudflare R2) | Cada área | Llega a Entregada |

El interruptor de facturas empieza apagado: al publicar, la forma de trabajar no cambia hasta el paso 5.

Van aparte, con su propio permiso: las funciones `browser-push` y `purge-old-orders`, el cambio de las llaves de Supabase y la mudanza a las cuentas de la empresa.

## Si algo sale mal

1. **El flujo de facturas no funciona en el día a día:** apagar el interruptor ([facturas y regreso](facturas-y-regreso.md)).
2. **Las pantallas fallan:** en Vercel, "Promote" del despliegue anterior. Es inmediato y la base no se toca. Antes, Caja termina o devuelve las facturas por cobrar.
3. **La base de datos:** los archivos de `supabase/rollback/`, del más nuevo al más viejo, con permiso por escrito. Borra las facturas y lo demás que se haya creado desde la publicación, así que solo tiene sentido el mismo día.

El plan gratis de Supabase no hace copias de seguridad. Antes de trabajar con órdenes reales hace falta el plan Pro.
