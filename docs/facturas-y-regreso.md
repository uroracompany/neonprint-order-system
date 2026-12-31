# Facturas: cómo encenderlas y cómo volver al flujo anterior

Decisión y motivos: [ADR 0009](adr/0009-factura-de-la-orden.md). El interruptor empieza **apagado**: publicar el código o aplicar la migración no cambia la forma de trabajar.

## Encender y volver

En **Administración → Cobros → Facturas**, tarjeta **Trabajar con facturas**. Cambia para todos al momento, sin publicar, y queda registrado quién lo cambió y cuándo.

| Nivel | Cuándo | Qué se hace | Quién |
|---|---|---|---|
| 1. Interruptor | El flujo nuevo no funciona en el día a día | Apagar "Trabajar con facturas" | Administración |
| 2. Versión guardada | Las pantallas nuevas fallan | Apagar el interruptor si se puede y publicar en Vercel la versión de antes de las facturas | Desarrollo |
| 3. Base de datos | Se decide no usar facturas nunca más | Exportar las facturas y ejecutar el paso inverso | Desarrollo, con permiso por escrito |

Se usa el primero que resuelva. El nivel 3 es el único que no se puede deshacer y no hace falta para volver a trabajar como antes.

**Control de facturación** ([ADR 0022](adr/0022-control-de-facturacion.md)) tiene su propio interruptor, al lado. Al apagarlo, lo que esperaba allí pasa a Caja, que escribe el código al cobrar. Para retirar sus tablas: primero [`20261231170000_close_sales.sql`](../supabase/rollback/20261231170000_close_sales.sql), que devuelve a Ventas sus personas y sus órdenes, y después [`20261231160000_billing_control.sql`](../supabase/rollback/20261231160000_billing_control.sql), las dos antes que cualquier paso del nivel 3.

### Qué pasa con las órdenes en curso

| La orden | Al apagar | Al encender |
|---|---|---|
| No tiene factura | Sigue con el flujo anterior | Diseño le hace su factura |
| Factura en borrador | El borrador se guarda, no se muestra, y la orden sigue con el flujo anterior | El borrador vuelve a verse |
| Factura por cobrar, sin pagos | Caja la cobra, o la devuelve y la orden sigue con el flujo anterior | Sin cambio |
| Factura con pagos o a crédito | Termina con su factura | Sin cambio |
| Ya estaba en Caja sin factura | Sin cambio | Termina con el flujo anterior, en "Órdenes" |
| En Producción o después | Sin cambio | Sin cambio |

### Nivel 2: versión guardada

La última versión sin facturas es el commit `9687068` del PR 67 (en la rama `staging`, `3251518`). Las tablas nuevas pueden quedarse: esa versión no las usa. Antes de publicarla, Caja termina o devuelve las facturas por cobrar, porque esa versión no puede cobrarlas. Las que ya tienen pagos se completan desde la orden o desde Créditos, y su factura queda al día.

### Nivel 3: retirar las tablas

1. Exportar `order_invoices`, `order_invoice_items`, `order_invoice_payments` e `invoice_flow_changes`.
2. Terminar o anular las facturas abiertas.
3. Publicar una versión del código sin la Analítica, la factura express ni la Administración nueva y ejecutar [`supabase/rollback/20261226220000_admin_any_order.sql`](../supabase/rollback/20261226220000_admin_any_order.sql), que cambia las funciones de la factura. Después [`supabase/rollback/20261226210000_business_analytics.sql`](../supabase/rollback/20261226210000_business_analytics.sql), que lee las facturas. Después [`supabase/rollback/20261226200000_express_invoices.sql`](../supabase/rollback/20261226200000_express_invoices.sql). Después [`supabase/rollback/20261226170000_admin_business_summary.sql`](../supabase/rollback/20261226170000_admin_business_summary.sql), que suma las facturas. Luego [`supabase/rollback/20261226050000_new_invoice_receipts.sql`](../supabase/rollback/20261226050000_new_invoice_receipts.sql), después [`supabase/rollback/20261226041000_invoice_billing_code.sql`](../supabase/rollback/20261226041000_invoice_billing_code.sql) y al final [`supabase/rollback/20261225190000_order_invoices.sql`](../supabase/rollback/20261225190000_order_invoices.sql).

Las órdenes conservan su número, su estado de pago y su autorización.

## El flujo anterior, como referencia

1. **Diseño completa la orden:** descripción, voucher y archivos, cada uno con nombre, área y responsable.
2. **Diseño la envía a Caja** y elige quién cobra. Si falta algo, no se puede.
3. **Caja registra el pago:** código escrito a mano y estado Pagado, Parcial o Crédito, sin montos. Crédito exige un cliente registrado.
4. **Caja autoriza Producción** en un paso aparte. Exige el pago y al menos un archivo con su área.
5. **Diseño envía a Producción**. Se revisan otra vez archivos, áreas y responsables.
6. **Si algo está mal, Caja la devuelve** con su motivo; al corregirla vuelve a Caja.
7. **Un pago parcial** permite producir, no entregar. Caja lo completa después.

| Paso | Flujo anterior | Con facturas |
|---|---|---|
| Enviar a Caja desde Diseño | `designer_send_order_to_quote_with_files` | `save_order_invoice` |
| Registrar el pago | `quote_save_cashier_payment` | `collect_order_invoice` |
| Autorizar Producción | `authorize_order_for_production` | `collect_order_invoice` (el primer pago) |
| Completar un pago parcial | `quote_resolve_production_partial_payment_cashier` | `collect_order_invoice` |
| Devolver para corregir | `return_quote_order_for_correction` | `return_order_invoice` |
| Corregir el código | al editar la orden | `change_invoice_billing_code` |
| Anular | no existe | `void_order_invoice` |
| Saldar créditos | `settle_credit_orders_checked` | `collect_order_invoice`, o `settle_invoiced_credits`, que usa el mismo comando de antes |
| Enviar a Producción | `send_order_to_production` | `send_order_to_production` |

Ninguna función del flujo anterior se borró ni cambió su lógica. No se retiran hasta que el dueño lo pida.

## Comprobar que los dos flujos funcionan

En staging o en una copia local, **nunca en producción**: ejecutar `supabase/tests/order_invoices.sql`. Crea sus propias órdenes, recorre los dos flujos y termina con `rollback`, sin guardar nada.
