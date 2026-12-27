# ADR 0011 — Entrega no es la única que entrega, y el Semi-Administrador trabaja con las pantallas de cada etapa

## Contexto

Solo la persona de Entrega asignada podía marcar una orden como entregada, pero en el local también la entregan los diseñadores ("le dan la cara" al cliente) y el Semi-Administrador. Este tenía que tomar antes la etapa, no quedaba escrito quién la dio ni quién la recibió, y a Entrega no le llegaba ningún aviso. Además, todo lo que hacía el Semi-Administrador estaba en un panel aparte ("Gestión") dentro de la pantalla de Ventas, con otras reglas y otros botones.

## Decisión

1. **Entregan tres**: la persona de Entrega que la tiene, quien la diseñó, y el Semi-Administrador si la creó, la vendió, la diseñó o tiene Entrega. Ventas no.
2. **Siempre después de llegar a Entrega** (`in_Completed`) y con el pago completo o a crédito. Nadie toma la etapa para eso.
3. **Una sola ventana y una sola función** (`DeliverOrderWindow`, `deliver_order`): quién la recibe y un comentario. Quien entrega sale de su cuenta; solo Entrega puede escribir que la llevó otra persona.
4. **Entrega se entera**: recibe un aviso y ve esa orden arriba, en una carta oscura, hasta que pulsa Enterado. El verde queda para lo nuevo por entregar.
5. **El Semi-Administrador tiene su pantalla** (`page-semi-admin.jsx`): todas las órdenes, quién tiene cada una y un botón. Tomar una etapa que tiene otra persona pide el motivo y le avisa. Lo que hace en una etapa usa la pantalla, las reglas y las funciones de esa etapa, que ahora también lo aceptan a él si la etapa es suya.
6. **Con la Caja de una orden también la cobra**, con factura o sin ella. El crédito y corregir un pago siguen siendo de Caja.

## Consecuencias

La misma migración repara dos fallos que ya estaban en producción: tomar una etapa y "Devolver" desde Caja se rechazaban siempre, porque cambiaban la orden sin decir desde qué comando. Las funciones anteriores siguen ahí para las pestañas abiertas durante la publicación, así que la migración se aplica antes que el código. Las entregas viejas no dicen quién recibió. El regreso está en `supabase/rollback/` y las pruebas en `supabase/tests/order_handover.sql`.

Queda por limpiar en otro cambio: los modos de Ventas y Semi-Administrador de `EditOrderModal` y sus acciones en `server/seller-order-actions-handler.js`, que ninguna pantalla usa ya.

## Alternativas

Que cada quien tome la etapa de Entrega antes de entregar deja a Entrega sin la orden y sin saber por qué. Una pantalla de Semi-Administrador con sus propias ventanas repetiría Diseño, Caja y Entrega y se separaría de ellas con el tiempo.
