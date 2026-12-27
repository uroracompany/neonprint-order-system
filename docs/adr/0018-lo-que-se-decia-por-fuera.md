# ADR 0018: lo que se decía por fuera queda en el sistema

Fecha: 2026-12-27. Estado: aceptado.

## Contexto

En la prueba completa, cinco cosas de todos los días no cabían en el sistema y terminaban en WhatsApp o a gritos: lo que pidió el
cliente, un archivo con problemas en Producción, el cuadre de Caja, una factura cobrada con un error y una orden que se vuelve urgente.

## Decisión

1. **Lo que pidió el cliente** (`order_requests`) va aparte de la descripción, que sigue siendo de Diseño. Lo escribe quien atiende al
   cliente (quien la vendió, Semi-Administración o Administración), con hasta 6 fotos por vez. No se reescribe: un cambio es otra
   entrada y Diseño recibe un aviso. Quien la escribió puede quitarla; en la base de datos queda. Una de esas fotos sirve de comprobante.
2. **911 en cualquier momento** antes de entregar (`set_order_priority`), por las mismas personas. Avisa a quien la tiene.
3. **Un archivo con problema** (`order_production_files.problem`) espera a Diseño sin mover la orden ni los demás archivos. Reemplazarlo,
   cambiar su área o responder es la respuesta, y vuelve a "Por hacer". Mientras espera, la base de datos no deja avanzarlo.
   Quien lo hace lo dice desde la tarjeta del archivo («El archivo está mal»), con hasta 4 fotos o archivos (`problem_file_ids`, categoría
   `reference`). A quien diseñó la orden le sale una barra roja que puede cerrar, porque quizás está con un cliente. La orden queda de
   primera en su lista, en rojo y moviéndose, y suena una campana cada medio minuto hasta que lo reemplaza o responde.
4. **Cuadre del día** (`get_cash_count`): lo que se recibió en un día de Santo Domingo, por persona y forma de pago. Lo ven Caja y
   Administración. Los pagos de una factura anulada se muestran, pero no cuentan.
5. **Corregir una factura cobrada** (`correct_collected_invoice`): solo Administración, con el motivo. Los pagos no se tocan. Si el total
   sube, queda la diferencia por cobrar; si baja, la devolución es otro pago, negativo, con su fecha, persona y forma. Una orden
   entregada no puede quedar debiendo por una corrección.

## Consecuencias

- Todo queda en el historial de la orden. El de una corrección lleva montos, y Producción no lo ve.
- Un pago puede ser negativo: quien sume pagos no debe filtrar por mayores que cero.
- Una orden está "Devuelta" también en Producción; se pregunta con `getReturnReason`, no con `return_reason`.

## Alternativas

- Devolver la orden completa a Diseño: detiene los archivos que están bien.
- Anular y hacer otra factura: obliga a cobrar de nuevo y descuadra el día en que se pagó.
