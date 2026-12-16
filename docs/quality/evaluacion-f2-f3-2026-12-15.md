# Evaluación F2 y F3 — 2026-12-15 (staging)

Pestañas separadas por rol (Diseño, Caja, Producción DTF, Entrega), pestaña al frente al medir.
Tiempos medidos en el navegador desde el clic hasta el cambio visible en la otra pestaña.

## F2 — Devolución de Caja a Diseño y reenvío (orden F98A7EA6)

| Paso | Resultado | Tiempo |
|---|---|---|
| Caja abre "Devolver al Diseñador" | El botón queda deshabilitado sin motivo; campo con etiqueta | — |
| Caja confirma | Mensaje "Orden devuelta a diseño" (solo emergente, no en la campana) | 1,0 s |
| Diseño recibe | Campana +1, aviso emergente, tarjeta "Devuelta" | 1,0 s / 1,2 s |
| Diseño abre el detalle | Motivo visible, historial de devolución | — |
| Diseño "Regresar a Caja" | Exige describir la corrección | 2,3 s confirmación |
| Caja recibe | Tarjeta "Regresada", aviso "Orden regresada", historial con la corrección y "Marcar entendido" | 1,9 s / 2,4 s |

Veredicto: **cumple**. Reglas de negocio (motivo obligatorio, historial a ambos lados, avisos al rol correcto) verificadas.

## F3 — Retrabajo de Entrega a Producción (orden 2454AE8E, área Digital, 2 archivos)

| Paso | Resultado | Tiempo |
|---|---|---|
| Entrega abre "Devolver archivos a producción" | Selección archivo por archivo, motivo de 1 a 1000 caracteres con contador | — |
| Entrega devuelve 1 de 2 archivos | Confirmación "La devolución fue enviada correctamente a Producción." | 2,4 s |
| Base de datos | Orden en Producción; solo el archivo elegido vuelve a "en producción"; el otro sigue completado; se conserva el responsable de Entrega | — |
| Avisos | Productor digital: campana "Archivo devuelto por Delivery". Entrega: solo emergente | — |
| Detalle de Entrega tras devolver | **Seguía en "Completada" con "Registrar entrega" activo** (F3-01) | 20 s+ |
| Intento de "Registrar entrega" sobre ese detalle | El servidor lo rechaza: "La orden no esta disponible para entrega" (sin daño de datos) | 2,4 s |

### Regreso (productor digital)

| Paso | Resultado | Tiempo |
|---|---|---|
| Producción ve la orden | Insignia "Devuelta por entrega"; el motivo aparece junto al archivo devuelto | — |
| Producción termina el archivo | Confirmación y luego una segunda ventana "Enviar a Entrega" con solo el Entrega original, ya elegido y bloqueado (F1-09) | — |
| Base de datos | Orden "Completada", los 2 archivos completados, mismo responsable de Entrega | 1,3 s |
| Avisos | Entrega recibía dos a la vez: "Nueva orden para entregar" y "Orden regresada de Producción" (F3-06); Caja también "Orden enviada a entrega" | — |

Veredicto: **cumple en datos y permisos; fallas de pantalla y avisos corregidas (F3-01, F3-06, F1-09 en retrabajo)**.

## Defectos

| ID | Gravedad | Rol | Defecto | Estado |
|---|---|---|---|---|
| F3-01 | Alta | Entrega | Tras devolver archivos, el detalle queda en "Completada" con "Registrar entrega" activo; el servidor rechaza la entrega | Corregido: el detalle se cierra al confirmar la devolución |
| F3-06 | Media | Entrega, Caja | Al volver un retrabajo, Entrega recibe dos avisos y Caja uno de un ciclo que no vio empezar | Corregido (migración `20261216180000`, aplicada en staging): queda solo "Orden regresada de Producción" |
| F1-09 | Media | Producción | En retrabajo, segunda ventana para elegir un Entrega que ya es fijo | Corregido para retrabajo: se envía directo y la confirmación lo dice. Primera entrega: sigue con dos ventanas |
| F2-07 | Baja | Producción | Detalle de Producción dice "Vendedor" en órdenes del diseñador | Corregido |
| F2-01 | Media | Producción | Al reenviar Diseño → Caja, el productor recibe "Orden en Caja" aunque la orden no llegó a Producción | Corregido (migración `20261216170000`, aplicada en staging) |
| F3-05 | Media | Entrega | Un detalle abierto no refleja cambios remotos (p. ej. Caja completa un pago parcial) hasta cerrarlo y abrirlo | Abierto; decisión de diseño a revisar (`preserveOpenOrderState`) |
| F2-04 | Baja | Caja, Entrega | "Vendedor" en órdenes creadas por el diseñador | Corregido: "Creada por" en Diseño, Caja y Entrega |
| F3-07 | Media | Entrega | Durante el retrabajo, cuando el archivo pasa a terminación, la orden aparece en la lista de Entrega como "Terminación" con "Registrar entrega" (conserva el responsable de Entrega) | Abierto: ocultarla o deshabilitar la acción hasta que vuelva a "Completada" |
| F2-02 | Baja | Diseño | El motivo aparece tres veces en el detalle (aviso, "Motivo de devolución", historial) | Abierto |
| F2-03 | Baja | Todos | Textos de aviso sin tilde ("requiere revision", "no esta disponible"); número de orden en minúsculas en avisos de Entrega | Abierto (con F1-18) |
| F2-05 | Baja | Diseño | La confirmación "Regresar a Caja" no es un `role=dialog` | Abierto (con F1-19) |
| F3-02 | Baja | Entrega | Casillas anunciadas como "on"; motivo con nombre accesible incompleto; radios con nombre técnico | Abierto (con F1-19) |
| F3-03 | Baja | Entrega | Dos archivos con el mismo nombre no se distinguen al elegir cuál devolver | Abierto |
| F2-06 | Baja | Caja | Cada tecla en el motivo de devolución vuelve a pintar las tarjetas de métricas | Abierto |

## No verificado

- Devolución de una orden de vendedor externo (F10).
- Teclado y lector de pantalla completos.

## Verificación en pantalla de las correcciones (segunda vuelta, misma orden)

- F3-01: al devolver un archivo, el detalle de Entrega se cerró, apareció la confirmación y la orden salió de la lista.
- F1-09 (retrabajo): la confirmación dice "Volverá a la misma persona de Entrega que la devolvió" y no se abre la segunda ventana; envío en 0,6 s.
- F3-06: Entrega recibió un solo aviso ("Orden regresada de Producción", 0,5 s) y su tarjeta volvió con "Regresada de Producción"; Caja no recibió aviso.
- "Creada por" visible en las tarjetas y detalles de Entrega y Producción.
