# Funcionalidades pendientes

## Revisar opciones de tipo de diseño al crear órdenes desde Diseño

- **Estado:** Revisión y planteamiento
- **Contexto:** temporalmente, el formulario del diseñador crea todas las órdenes como `Diseño Interno` y no muestra el selector de `Diseño Interno` / `Diseño Externo`.
- **Decisión pendiente:** definir si las dos opciones deben volver a mostrarse en el formulario del diseñador o si se retiran definitivamente de ese flujo.
- **Criterios para decidir:** necesidad operativa de órdenes externas creadas por Diseño y el punto adecuado del proceso para cargar sus archivos.
- **Alcance actual:** no reactivar el selector ni cambiar el flujo de carga; la revisión queda pendiente.

## Revisar si el comprobante de pago debe seguir siendo obligatorio en Caja

- **Estado:** Revisión y planteamiento
- **Contexto:** por ahora Caja mantiene obligatoria la imagen del comprobante al registrar un pago. El drawer de detalle deja de mostrar esa imagen y su botón de visualización.
- **Decisión pendiente:** definir si se conserva el requisito de imagen para registrar el pago o si se elimina. También definir el futuro flujo de marcar el pago mediante un selector y confirmar la orden para producción.
- **Criterios para decidir:** control/auditoría de pagos, facilidad operativa y coordinación con la confirmación para producción.
- **Alcance actual:** no cambiar validación, carga ni escritura del pago; solo retirar la vista del comprobante del drawer. La política sigue vigente hasta que se resuelva la revisión.
