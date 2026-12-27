# ADR 0010 — Producción trabaja por archivo, y Ploteo reparte a una impresora

## Contexto

El tablero de Producción mostraba órdenes, y cada productor veía solo lo suyo. En el taller el trabajo es el archivo: DTF hace tres cosas distintas (Textil, UV y Stickers), cada una en su impresora, y nada lo decía; en Ploteo un líder recibe todo y lo reparte en una sala con 4 o 5 personas y 3 o 4 computadoras, cada una conectada a una impresora. Además, al enviar la orden todo pasaba a `in_production`, así que no se sabía qué se estaba imprimiendo de verdad.

## Decisión

1. **La unidad es el archivo.** Cada carta es un archivo con su imagen y un solo botón, en tres pasos: Por hacer, En máquina y Terminación. Es la misma pantalla para DTF, Digital y Ploteo.
2. **El tipo se guarda en el archivo** (`print_type`: `textil`, `uv`, `sticker`, `estandar`, `roland`). Lo elige Diseño junto al área y sin él la orden no va a Caja; Banner y viniles son Estándar. El líder lo corrige al repartir: el archivo toma el tipo de la impresora a la que lo manda.
3. **"En máquina" es un hecho aparte** (`machine_started_at`), no un estado nuevo: `status` y todo lo que depende de él (seguimiento, avisos, reportes, Entrega) sigue igual.
4. **Un área puede tener líder** (`production_areas.leader_id`). Si lo tiene, recibe por defecto todo lo del área y sus compañeros ven toda la sala. Diseño puede elegir a otra persona del área mientras no se haya empezado; a esa le llega directo, sin esperar a que el líder le ponga impresora. Sin líder, cada quien ve lo suyo, como antes.
5. **El trabajo se manda a una impresora, no a una persona** (`production_printers`, `printer_id`). Quien pulsa Empezar queda como responsable. Cada computadora recuerda en su navegador cuál es su impresora; cada empleado entra con su cuenta.
6. **Administración decide** el líder y las impresoras. Una impresora no se borra: queda fuera de uso y lo que esperaba en ella vuelve al líder. Ploteo y DTF tienen impresoras; Digital no, y Taller muestra a sus personas. Sin líder, lo de un tipo es de la única impresora que lo hace.
7. **Todo pasa por funciones de la base de datos**, que revisan el área, el líder, el paso y que la orden siga en Producción.

## Consecuencias

Las órdenes que ya estaban en camino no tienen tipo: se ven con "Sin tipo" y se pueden trabajar. DTF y Digital conservan la transferencia de un archivo a un compañero; en una sala no hace falta. Producción ya no archiva órdenes: lo terminado sale solo del tablero, "Listos hoy" lo muestra y el buscador lo encuentra durante 30 días. La migración acepta el código anterior, así que se aplica antes de publicarlo; el regreso está en `supabase/rollback/` y las pruebas en `supabase/tests/production_room.sql`.

## Alternativas

Un área por tipo (DTF Textil, DTF UV) duplicaría personas, permisos y reportes de un mismo departamento. Un estado nuevo para "en máquina" obligaría a cambiar cada pantalla que lee el estado del archivo. Repartir a personas no coincide con la sala: la cola es de la impresora y la atiende quien esté libre.
