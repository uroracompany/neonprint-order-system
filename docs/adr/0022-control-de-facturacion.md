# ADR 0022: los diseñadores atienden y venden, y Control de facturación revisa antes de Caja

Fecha: 2026-12-31. Estado: reemplazado por el [0023](0023-control-de-caja.md), salvo que Diseño atiende y vende.

## Contexto

La empresa cambia: quien diseña también atiende al cliente y pone el precio. Las personas de Ventas pasan a revisar cada factura y a
registrarla en el sistema de facturación de la empresa, que es otro programa. Hoy ese código lo escribe Caja mientras cobra.

## Decisión

1. **El recorrido:** Diseño envía la factura, Control la revisa y escribe su código, y Caja la cobra. No es una etapa nueva de la orden:
   sigue en `in_Quote`, y lo que falta lo dice la factura (`order_invoices.needs_review`).
2. **Es un puesto propio** (`billing`, `/billing`). No cobra ni toca los pagos: quien registra no es quien recibe el dinero.
3. **Es una sola lista para todas las personas de Control.** Primero express, después quien espera en el local y después WhatsApp. Se ve
   quién tiene abierta cada factura, para no registrarla dos veces; no la bloquea.
4. **Control puede corregir el precio**, con el motivo, y Diseño recibe el aviso. Si el cliente ya pagó por WhatsApp no: la devuelve.
5. **Si no hay nadie en Control**, Caja o Administración escriben el código y queda registrado quién fue.
6. **Un interruptor de Administración** (`billing_control_changes`) lo enciende y lo apaga. Empieza apagado: las facturas van directo a Caja.
7. **El módulo de Ventas se elimina.** Sus personas pasan a Control con la misma cuenta, y lo que no habían enviado pasa a un diseñador
   (`20261231170000_close_sales.sql`). Quién vendió cada orden no cambia.
8. **Diseño gana lo que solo tenía Ventas:** el pedido del cliente, el 911, cancelar antes de cobrar, y además pasar la orden a otro diseñador.
9. **`Pending` queda para quien atiende sin diseñar**: el Semi-Administrador. Las órdenes de Administración empiezan en Diseño.

## Consecuencias

- Orden para publicar: `20261231160000_billing_control.sql`, el código y la función `browser-push`, y después
  `20261231170000_close_sales.sql`. Antes de esa última, quien era de Ventas no tiene página.
- Las funciones `seller_*` siguen en la base de datos sin que nadie las llame, para poder volver. Se quitan en otro cambio.
- El código sigue escribiéndose a mano: no hay conexión con el sistema de facturación.

## Alternativas

- Un estado nuevo en la orden: obliga a cambiar seguimiento, Analítica y todos los tableros por un paso que es de la factura.
- Que Caja siga escribiendo el código: es la espera que la empresa quiere quitar de la vitrina.
- Repartir las facturas entre las personas de Control: con pocas personas, una lista común no deja nada esperando a quien no está.
