# ADR 0015 — Administración trabaja cualquier orden con el rol de su etapa

## Contexto

Administración podía intervenir una orden ([ADR 0012](0012-administracion-para-el-dueno.md)), pero no trabajarla: no creaba la factura, no escribía la descripción, no cobraba ni entregaba, y cada cambio pasaba por una ventana aparte. En la práctica el dueño cubre a quien falta y lleva órdenes suyas. Además, "Mover a otra etapa" dejaba una orden en Caja sin su factura, y editar una orden que ya estaba en Producción fallaba.

## Decisión

1. **Al abrir una orden se entra con el rol de quien tiene el siguiente paso**, la tenga quien la tenga, con las mismas pantallas de ese rol. La orden no cambia de persona, y el historial dice Administración.
2. **"Cambiar rol" vuelve a cualquier rol por el que ya pasó**, para corregir lo suyo sin mover la orden. El cliente se corrige hasta que se cobra la factura; la entrega, la prioridad, la descripción y el Voucher, hasta entregar; los archivos, hasta que pasa a Entrega. De una factura cobrada solo se corrige el código.
3. **Cambia quién puede, no lo que se exige.** Administración se salta de quién es la orden, no los requisitos: factura para Caja, código para cobrar, comprobante de WhatsApp, pago o crédito y área de cada archivo para Producción, y pago para entregar. Una orden bloqueada, cancelada o archivada no se trabaja hasta liberarla. Lo decide la base de datos.
4. **Una orden nueva empieza en Ventas o en Diseño, con él o con otra persona**, y Administración puede llevarla en Ventas, Diseño o Caja. El filtro "Las mías" las junta.
5. **Quien tiene la orden ve qué cambió**: una etiqueta verde en la lista y, al abrirla, quién, cuándo y cada cosa antes y después, hasta que pulsa Enterado. Un aviso por guardado, a quien la tiene y a quien había puesto ese dato. Si dos guardan a la vez, el segundo ve primero lo que cambió.

## Consecuencias

Las pantallas de cada rol son una sola: lo que mejore en Diseño mejora también para Administración. Desaparece la ventana "Gestionar archivos". Lo que no es trabajo de ningún rol (mover, bloquear, cancelar, archivar) queda en "Administrar". Funciona con las facturas encendidas o apagadas.

La migración `20261226220000_admin_any_order.sql` va antes que el código y tiene su regreso en `supabase/rollback/`. Cambia funciones que ya existen línea por línea y se detiene si no las encuentra como espera. Prueba: `supabase/tests/admin_any_order.sql`.

## Alternativas

Pasar la orden a nombre de Administración para trabajarla habría sacado la orden de la lista de su dueño y cambiado sus números. Entrar como si fuera el empleado (con su cuenta) borraría quién lo hizo. Una pantalla propia con todos los campos repetiría las cinco que ya existen.
