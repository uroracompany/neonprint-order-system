# Control de caja: cómo publicarlo y cómo volver

Decisión y motivos: [ADR 0023](adr/0023-control-de-caja.md). Trabajar con facturas es la única forma: ya no hay interruptores.

## Publicar

Con el taller cerrado, porque el código de antes no funciona con la base de datos nueva. Siempre en este orden:

1. Las migraciones, si no están: `20261231160000_billing_control.sql`, `20261231170000_close_sales.sql`, `20270102100000_cash_control.sql` y `20270102110000_one_cash_post.sql`. La última se detiene si alguien sigue con el puesto de Ventas.
2. El código y la función `browser-push`, enseguida.
3. Comprobar una orden de cada tipo: local, WhatsApp, express y una parte.

Las dos últimas migraciones guardan en `private.before_cash_control` cómo estaba cada función y qué órdenes movieron, para poder volver.

### Qué pasa con las órdenes en curso

| La orden | Qué pasa |
|---|---|
| En Diseño | Sigue en Diseño y sale completa, con su factura |
| Creada y sin diseñador (de Ventas) | Pasa a Diseño |
| En Control de facturación o en Caja, con factura | Aparece en Control de caja. Si tenía código, lo conserva |
| Autorizada o pagada, sin enviar | Queda como pagada: pasa sola si está completa, o dice qué falta |
| En Caja sin factura y sin pago | Regresa a Diseño para que le haga su factura |
| Con una parte pagada, en Producción o después | El resto se registra en su factura, o en **Sin factura** si no tiene |
| A crédito, entregada, cancelada o archivada | Sin cambio |

Ninguna se borra, se cobra otra vez ni empieza de nuevo.

## Volver

| Nivel | Cuándo | Qué se hace |
|---|---|---|
| 1. Arreglar | Falla una pantalla | Corregir y publicar |
| 2. Volver a dos puestos | La forma nueva no funciona | Publicar el código de antes y ejecutar los pasos inversos |
| 3. Retirar las facturas | Se decide no usarlas nunca más | Exportarlas y seguir con los pasos inversos anteriores, con permiso por escrito |

**Nivel 2.** Con el taller cerrado: publicar el commit anterior y ejecutar [`20270102110000_one_cash_post.sql`](../supabase/rollback/20270102110000_one_cash_post.sql) y después [`20270102100000_cash_control.sql`](../supabase/rollback/20270102100000_cash_control.sql). Lo que se confirmó queda confirmado y lo que pasó a Producción se queda allí. Antes hay que cerrar las órdenes sin cobro que esperan a Administración; si queda alguna, el paso se detiene y no cambia nada. Para volver además a Ventas: [`20261231170000_close_sales.sql`](../supabase/rollback/20261231170000_close_sales.sql) y [`20261231160000_billing_control.sql`](../supabase/rollback/20261231160000_billing_control.sql).

**Nivel 3.** Después del nivel 2 completo:

1. Exportar `order_invoices`, `order_invoice_items` y `order_invoice_payments`, y terminar o anular las facturas abiertas.
2. Publicar una versión del código sin la Analítica, la factura express ni la Administración nueva.
3. Ejecutar en este orden los archivos de `supabase/rollback/`: `20261226220000_admin_any_order.sql`, `20261226210000_business_analytics.sql`, `20261226200000_express_invoices.sql`, `20261226170000_admin_business_summary.sql`, `20261226050000_new_invoice_receipts.sql`, `20261226041000_invoice_billing_code.sql` y `20261225190000_order_invoices.sql`.

Las órdenes conservan su número, su estado de pago y su autorización.

## Comprobar que funciona

En staging o en una copia local, **nunca en producción**: ejecutar `supabase/tests/cash_control.sql`. Crea sus propias órdenes, recorre el camino completo y termina con `rollback`, sin guardar nada.
