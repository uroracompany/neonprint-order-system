# ADR 0009 — La factura de la orden va a Caja y autoriza Producción

## Contexto

Caja recibía la orden, escribía a mano el código de la factura y marcaba el pago, sin montos (ADR 0007), y luego autorizaba Producción en otro paso. En el taller ocurre distinto: quien atiende hace la factura, el cliente la paga en Caja o por WhatsApp, y con ese pago se puede producir. El dueño pidió que el sistema siga ese orden y que se pueda volver al flujo anterior.

## Decisión

1. **La factura es un registro propio** (`order_invoices`, sus líneas y sus pagos), con un número interno automático desde F-1001. La base de datos calcula total, pagado y pendiente. Hay una sola factura activa por orden.
2. **La crea quien lleva la orden:** Diseño, o Ventas cuando el cliente trae su diseño. Al enviarla, la orden pasa a `in_Quote`, para que seguimiento, avisos, reportes y Entrega sigan igual.
3. **Cobrar autoriza.** El primer pago (todo, una parte o a crédito) autoriza Producción en la misma operación. Diseño puede completar la orden mientras Caja cobra; a Producción pasa solo con factura autorizada y orden completa.
4. **Sin código de facturación no hay cobro ni autorización.** Lo escribe Caja con el primer pago y es el número que llevan la orden, Créditos y los reportes. Corregirlo es un paso aparte que queda en el historial.
5. **El pago lo marca quien puede saberlo.** En el local, solo Caja. Por WhatsApp lo dice quien atiende, con la foto del comprobante obligatoria, y Caja confirma que el dinero llegó.
6. **Se construye al lado del flujo anterior.** Tablas, funciones y pantallas son nuevas. El interruptor "Trabajar con facturas" (Administración) empieza apagado y cambia sin publicar.
7. **La orden conserva `payment_status`, `invoice_number` y su autorización.** `private.sync_order_invoice` impide que orden y factura se contradigan aunque la orden se mueva desde una pantalla del flujo anterior.
8. **Los montos los leen** Caja y Administración (todas las facturas) y Diseño y Ventas (las de sus órdenes). Producción y Entrega no. Nadie escribe las tablas: solo las funciones, atadas a la versión que se vio.

## Consecuencias

Reemplaza la regla de no guardar montos del ADR 0007 para las órdenes con factura; los créditos anteriores siguen sin monto. Mientras convivan los dos flujos, un cambio en el envío a Caja, el cobro o la autorización se prueba con el interruptor encendido y apagado (`supabase/tests/order_invoices.sql`). La factura es interna, sin valor fiscal. Cómo volver: [facturas-y-regreso.md](../facturas-y-regreso.md).

## Alternativas

Agregar montos a la orden mezclaría dos responsabilidades y no permitiría borradores, devoluciones ni varios pagos. Reemplazar el flujo anterior ahorraría código, pero volver exigiría programar. Una variable de entorno como interruptor obligaría a publicar para cambiarlo.
