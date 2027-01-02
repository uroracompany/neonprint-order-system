# ADR 0023: un solo puesto, Control de caja, confirma y la orden pasa sola a Producción

Fecha: 2027-01-02. Estado: aceptado. Reemplaza al [0022](0022-control-de-facturacion.md) en todo salvo en que Diseño atiende y vende.

## Contexto

La empresa registra cada venta en otro sistema, el de facturación, y es allí donde la caja recibe el dinero. Tener aquí dos puestos,
Control de facturación y Caja, hacía esperar dos veces la misma orden, y después Diseño tenía que enviarla a Producción.

## Decisión

1. **Un puesto, Control de caja** (`quote`, `/quote`). Recibe la orden, la registra en el otro sistema, escribe su código y confirma el pago.
   El código se puede guardar antes: **Registrada, falta el pago**.
2. **La orden sale de Diseño completa.** La misma lista la revisan la pantalla y la base de datos (`private.order_missing`): cliente, lo que
   pidió, voucher (menos las express), un archivo final con su área, su tipo y quién lo produce, y la factura. Por WhatsApp, también la foto
   del pago.
3. **Al confirmar pasa sola a Producción.** El pago se guarda siempre. Si en ese momento algo lo impide, la orden queda **Pagada, falta…**,
   se avisa a quien puede resolverlo y pasa sola cuando se corrige.
4. **Antes de confirmar** Diseño la puede traer de vuelta. Si cambia la factura después de registrada, Control ve el código anterior y guarda
   otro antes de confirmar. **Después**, se puede deshacer con su motivo mientras nadie haya empezado a producir.
5. **El Semi-Administrador no toca dinero**, ni en la base de datos ni en la pantalla. Sí produce los archivos de las órdenes que diseñó,
   después del pago.
6. **Administración** puede confirmar como respaldo y queda registrado. Aprueba lo que no se cobra (garantía o regalo). Ya no asigna
   vendedor, no registra pagos sin factura y no envía a mano a Producción: solo termina de pasar lo que ya está pagado.
7. **No hay interruptores.** Trabajar con facturas es la única forma.

## Consecuencias

- Orden para publicar: `billing_control`, `close_sales`, `20270102100000_cash_control.sql`, `20270102110000_one_cash_post.sql` y el código
  enseguida, con el taller cerrado. El código de antes no funciona con esta base de datos.
- Las personas de Control de facturación pasan a Control de caja con la misma cuenta (`/billing` lleva a `/quote`).
- Las órdenes en curso siguen su camino sin cobrarse otra vez. Las que nunca tuvieron factura están en **Sin factura** hasta que se acaben.
- El código del otro sistema se escribe a mano: no hay conexión entre los dos.

## Alternativas

- Seguir con dos puestos: la misma orden espera dos veces.
- Que Diseño siga enviando a Producción: depende de que alguien se acuerde después del pago.
- No guardar el pago cuando falta algo: el cliente ya pagó en el otro sistema, y los dos dirían cosas distintas.
