# ADR 0017: cuando el servidor va lento

Fecha: 2026-12-27. Estado: aceptado.

## Contexto

En la segunda vuelta de la prueba completa (una sala entera trabajando sobre el servidor gratis de staging) hubo ratos en que
una petición tardaba de 15 a 60 segundos. El dinero cuadró al centavo, pero las pantallas mentían: listas viejas sin decirlo,
personas enviadas a la entrada, archivos "fallidos" que sí se guardaron, ventanas abiertas después de guardar y el mismo aviso
dos veces. Además, una ventana abierta desde antes de un cambio seguía con el programa viejo y leyó "12,50" como 1,250.

## Decisión

1. **Lo viejo se dice.** `useReadings` y `utils/freshness.js` marcan una lista que no se pudo leer. `ConnectionStatusBanner` avisa
   "El sistema va lento" y la lista se vuelve a leer sola, cada vez con más pausa (5 s hasta 60 s).
2. **Nadie sale de su sesión por lentitud.** El perfil se pide tres veces, con 20 s cada una. Si no llega, `ProtectedRoute` espera con
   "Intentar ahora". Solo una sesión vencida lleva a la entrada.
3. **Guardar cierra.** Una acción termina cuando el servidor confirma; volver a leer la lista no la retiene más de 2.5 s
   (`waitBriefly`). Entrega muestra el cambio con lo que devolvió el servidor.
4. **Un error revisa antes de hablar.** Si la respuesta se perdió, se lee otra vez: si ya estaba hecho, se da por hecho.
   Un reintento de archivo no borra uno que ya está en la orden.
5. **Un aviso se dice una vez.** `useNotifications` recuerda los que anunció y no pierde los que llegaron mientras leía.
6. **Una ventana vieja lo sabe.** `useNewVersion` compara cada 10 minutos, y al volver a la ventana, el programa abierto con el
   publicado. Ofrece "Actualizar"; nunca recarga sola, porque alguien puede estar escribiendo.

## Consecuencias

- Esto evita daños y confusión, pero no hace más rápido al servidor. Para enero hace falta uno mayor (ver
  `docs/puesta-en-marcha.md`).
- Quien lea una lista nueva usa `useReadings`; quien guarde, `waitBriefly`.
