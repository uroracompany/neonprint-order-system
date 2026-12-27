# ADR 0019: un trabajo se puede parar, y las cartas de Producción son pequeñas

Fecha: 2026-12-27. Estado: aceptado.

## Contexto

Una máquina se daña, falta material o se va la luz, y el sistema seguía diciendo "En máquina": Ventas le prometía al cliente algo que
no iba a salir. Además, el taller usa computadoras con pantallas pequeñas, donde cabían tres trabajos, y un pedido express no se
distinguía de los demás.

## Decisión

1. **Parado no es otro paso.** El archivo se queda donde está con su motivo (`order_production_files.stop_reason`, `stopped_at`,
   `stopped_by`) y va después de lo que sí se puede hacer. Mientras está parado, la base de datos no deja avanzarlo; sí regresarlo.
2. **Uno o toda la máquina** (`stop_production_files`): la impresora del archivo o, donde nadie reparte, la de su tipo. "Seguir" lo
   retoma y ofrece retomar los demás que se pararon por lo mismo. A quien atiende al cliente le llega un aviso por orden.
3. **Deja de estar parado solo** si cambia de impresora, tipo, área o archivo, o si pasa a esperar a Diseño: lo que lo paró ya no aplica.
4. **Lo ven los demás** con su motivo en la carta y en la orden (`getStoppedWork`, en `orderStage.js`): Ventas, Diseño,
   Semi-Administración y Administración. A una impresora con algo parado no se le sugieren trabajos.
5. **La carta dice lo mínimo:** imagen, orden, cliente, nombre, día, tipo y un botón. Lo demás está en su menú o en el detalle.
6. **911 y Express** se marcan igual en todas las listas (`OrderMarks`). En la cola va primero 911, luego Express y luego la fecha.

## Consecuencias

- Una orden puede tener un archivo parado y otros en marcha: su etapa no cambia y la fecha de entrega tampoco.
- La lista de Ventas trae solo los archivos parados, como `stopped_files`; hay que publicar la migración antes que el código.

## Alternativas

- Un paso "Parado" en el tablero: se pierde en qué paso estaba y hay que devolverlo a mano.
- Bloquear la orden: detiene también los archivos que sí se pueden hacer, y es de Administración.
- Parar la impresora en Administración > Taller: lo descubre quien está delante de la máquina, no el dueño.
