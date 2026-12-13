# Archivos de órdenes de Diseñador

Plan ID: 20261210-designer-order-files
STATUS: DRAFT
Baseline: cf59638cd441fccc07b721e7b4b3f5ac0fbc824b (checkout local de trabajo con cambios previos; revalidar contra la rama de entrega).
Solicitud original: simplificar el flujo con brochure obligatorio al crear, modal con Información/Archivos/Historial, carga inmediata con progreso, tarjetas compartidas con Producción, edición en cualquier estado, historial y actualización en tiempo real; preservar los demás flujos.

## Plan corto

1. **Creación.** En CreateOrderModal.jsx y OrderFormFields.jsx, disponer el formulario y el Voucher obligatorio de Diseñador en dos columnas flex con una columna en pantallas estrechas. Reusar la zona existente de arrastre y vista previa, el servicio de cargas y los roles de archivos de la orden. Guardar el Voucher con la creación y mantener los botones actuales. Las órdenes históricas no se bloquean retroactivamente.
2. **Detalle y archivos.** En page-designer.jsx abrir Información con «Ver orden» y Archivos con el botón de la tarjeta. Mover el historial a su pestaña usando OrderParticipationTimeline. Reusar FileCard, el cargador, la vista previa autorizada y las acciones de descarga. Mostrar nombre original debajo de la vista previa o ícono. Cambiar el flujo de borradores por carga y guardado por archivo con progreso real, área automática al elegirla y error/reintento por operación. Sin versiones ni comentarios.
3. **Reglas y auditoría.** Conservar autorización por rol, orden y responsable. Separar el permiso de editar archivos del estado de la orden en UI y servidor/SQL. Alinear también el permiso del cargador en server/storage-gateway.js. Adaptar los comandos de guardar, sustituir y quitar para conservar consistencia entre order_files, order_production_files y asignaciones, sin quitar un original si falla su sustitución. Registrar actor, momento, acción y cambios de estado/área con el historial existente o ampliando sus eventos. Conservar las reglas de transición de Caja y alinear UI y RPC para exigir un archivo de producción persistido con área; Voucher excluido.
4. **Producción y tiempo real.** En page-production.jsx reusar la misma presentación FileCard con los botones actuales de estado y sus permisos. Usar useOrdersRealtimeSync y realtimeCoordinator para invalidar y recargar únicamente la orden abierta y los recursos pertinentes cuando cambie un archivo, su área o su estado. Verificar propagación de altas, reemplazos, bajas y cambios con dos sesiones y reconciliación tras reconexión.

## Puntos revisados y archivos previstos

- CreateOrderModal, OrderFormFields y uploadOrderAsset: actualmente el flujo Diseñador omite la subida presente en la creación; el cargador usa fetch para el PUT y requiere adaptar el transporte si se muestra progreso en bytes.
- page-designer: la acción Archivos hace scroll, el historial se despliega en línea, la edición de archivos se liga a IN_DESIGN y Caja comprueba assets y metadatos.
- page-production, FileCard, OrderParticipationTimeline, useOrdersRealtimeSync y realtimeCoordinator: puntos de reutilización. El hook por defecto observa orders, y Producción observa order_production_files, pero no order_files en esa suscripción.
- Supabase: revisar versiones vigentes de designer_send_order_to_quote, guardado y eliminación de archivos, acceso a assets, acciones de estado y publicación Realtime, además del contrato de creación. Agregar migración acotada si procede.

## Decisión acordada

- **Órdenes cerradas.** El reemplazo queda registrado con su autor y fecha y se refleja en tiempo real. La orden conserva su estado y el cambio no entra automáticamente en la cola de Producción. Cuando se necesite fabricar el archivo nuevo, usar el flujo de reproceso existente según sus estados y permisos vigentes. Verificar sus límites según el tipo de cierre durante la implementación.

- **Órdenes abiertas.** Al terminar un reemplazo, el archivo vuelve a Pendiente y conserva su área de producción. Actualizar el avance y la vista de Producción sin recargar. Si falla el reemplazo, el original conserva su estado.

- **Voucher.** Es el mismo archivo que hoy se llama Imagen de orden de trabajo o voucher. Mostrar «Voucher», reutilizar el tipo de archivo y los formatos actuales, y exigirlo al crear la orden en Diseñador.

## Referencias visuales

Las imágenes mencionadas no estaban adjuntas. Guiarse por la descripción y los componentes del proyecto. Si llegan las imágenes, usarlas para ajustar el aspecto.

## Aceptación y revisión

- Diseñador solo crea con un Voucher válido, y Caja permanece bloqueada hasta persistir un archivo con área. El Voucher nunca cuenta como archivo de producción.
- En orden asignada, alta, reemplazo, área y baja se guardan y muestran autor y fecha. Error visible, reintento sin duplicados y original intacto si el reemplazo falla. Revalidar concurrencia y edición en todos los estados, en especial último archivo y área usada por Producción.
- Reemplazar un archivo en una orden abierta conserva el área, pasa a Pendiente y actualiza ambas vistas. Una acción de Producción sobre el original no debe marcar completado el reemplazo.
- Reemplazar un archivo en una orden cerrada registra la acción sin alterar el cierre ni crear trabajo automáticamente. Verificar el reproceso existente en los estados que lo admiten.
- Producción y Diseñador ven los cambios en la orden abierta sin recargar, con control de acceso y conservación de los botones de estado vigentes.
- Requiere revisión de seguridad por acceso/RPC/Storage/SQL, QA visual de los cambios y pruebas focalizadas de autorización, fallo y concurrencia, flujo Caja y sincronización entre sesiones. Referencias visuales descritas, no inspeccionadas.





