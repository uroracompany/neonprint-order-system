# ADR 0013 — La factura express crea la orden, se cobra y pasa sola a Producción

## Contexto

Algunos clientes piden algo muy simple y lo esperan: un logo, un banner pequeño. Con las facturas ([ADR 0009](0009-factura-de-la-orden.md)) ese pedido recorría lo mismo que uno grande: crear la orden, poner el voucher, preparar los archivos, hacer la factura, esperar a Caja y volver para enviarla a Producción.

## Decisión

1. **Una sola ventana en Diseño** crea la orden y su factura: cliente, qué se hace, departamento, tipo, quién lo hace, precio, dónde paga y el archivo. La entrega es hoy.
2. **Uno o dos productos, cada uno de cualquier departamento.** Nunca más de dos: con algo más se sigue como orden normal, con el cliente y lo escrito.
3. **Caja la cobra sin salir de su lista**, siempre completa y con su código de facturación. Una parte o crédito se cobra desde la factura completa.
4. **Pasa sola a Producción** cuando está cobrada y cada producto tiene su archivo, en el orden en que ocurra. Si falta algo no falla nada: la orden espera en Caja y Diseño ve qué subir, o la envía con el botón de siempre.
5. **No lleva voucher.** Su archivo es el trabajo.
6. **Es una orden como las demás.** Lo único distinto es `orders.express`, la lista de sus productos (nombre, departamento, tipo, persona y archivo), sin precios porque Producción la lee. Vacía, es una orden normal.

## Consecuencias

El botón solo aparece donde las facturas están encendidas. `send_order_to_production` conserva sus reglas; su parte final es ahora `private.route_order_to_production`, que también usa el paso automático. Por WhatsApp la factura espera como borrador hasta que sube la foto del pago; si eso falla, la orden queda guardada en Diseño.

La migración `20261226200000_express_invoices.sql` va antes que el código y tiene su regreso en `supabase/rollback/`. Prueba: `supabase/tests/express_invoices.sql`.

## Alternativas

Una tabla aparte para lo express duplicaría listas, avisos y permisos. Una marca de sí o no obligaría a adivinar qué archivo es de qué producto. Que Caja la enviara a Producción le daría un paso que no es suyo y no serviría cuando el archivo llega después del pago.
