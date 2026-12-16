# Evaluación día 6: regresión completa por rol (2026-12-16)

Entorno: staging (`yhnjojixrepwolpaqecq`), app local con el código publicado del día 5 (`d97e320`). Una pestaña por rol en su propio subdominio (Diseño, Caja, Productor digital, Productor DTF, Entrega); el dueño inició cada sesión.

## Recorrido

La orden **#934802AD** ("Regresión día 6: banner digital + camisetas DTF", un archivo digital y uno DTF) recorrió el flujo completo, con un retrabajo, sin errores de lógica ni de permisos.

| Paso | Resultado |
|---|---|
| Diseño crea la orden y pega el voucher | Correcto |
| Diseño sube dos archivos y asigna Digital y DTF | El responsable se eligió solo en cada área (una persona por área) |
| Diseño → Caja | Caja recibió la orden y el aviso al instante |
| Caja abre la orden desde la campana, registra "Pagado" con código y autoriza | Correcto |
| Diseño → Producción | El detalle abierto se actualizó solo; la ventana trajo los dos responsables elegidos |
| Digital y DTF abren la orden desde su aviso y completan sus archivos | Correcto; el último archivo pidió dos ventanas (F1-09, corregido abajo) |
| Entrega abre la orden desde su aviso | Correcto; el detalle no mostraba la descripción (corregido abajo) |
| Entrega devuelve el archivo DTF con motivo | La orden salió de Entrega; DTF recibió el aviso y vio el motivo junto al archivo |
| DTF pasa el archivo a terminación | La tarjeta de Entrega dijo "En terminación" con el botón deshabilitado y la explicación (F3-07 verificado en vivo) |
| DTF completa | Volvió sola a la misma persona de Entrega; un solo aviso "Orden regresada de Producción" |
| Entrega registra la entrega | Estado "Entregado" |
| Producción digital: lista | Producción primero, luego completada y luego entregada (F1-17 verificado en vivo) |

Además se verificó en vivo:

- **F5-02:** la campana abre la orden en los cuatro módulos y la marca como leída.
- **F5-04:** la campana de Caja muestra el estado real de las alertas del navegador.
- **Avisos de la orden:** los 20 avisos de #934802AD llegaron a quien corresponde. Las acciones propias quedaron solo como aviso emergente.
- **Aviso "duplicado" de Diseño:** había dos avisos "Orden completada" para #2454AE8E. No es un defecto: esa orden se completó dos veces porque pasó por un retrabajo en el día 3.

## Defectos encontrados y corregidos

| # | Sev. | Módulo | Defecto | Corrección |
|---|---|---|---|---|
| R6-01 | Alta | Caja | "Autorizada para enviar a Producci�n": un carácter dañado en el código. Otro igual en el contador de órdenes cuando falla la carga | Restaurados ("ó" y "—"). Nueva prueba que falla si vuelve a entrar un carácter dañado en el código de la app |
| R6-02 | Alta | Entrega | El detalle no mostraba la descripción del trabajo: quien entrega no sabía qué entregaba | "Descripción del trabajo" a todo el ancho en "Datos de la orden". La tarjeta sigue sin descripción (igual que en Producción, por diseño) |
| R6-03 | Media | Caja | El detalle no mostraba la descripción ni la fecha de entrega | Agregadas al panel "Información de la orden" |
| F1-09 | Media | Producción | Dos ventanas seguidas al completar el último archivo (confirmar y asignar Entrega) | Una sola ventana, "Completar orden y enviar a Entrega", con el botón "Completar y enviar a Entrega". En un retrabajo queda solo la confirmación, porque no hay nada que elegir. Cerrar la ventana no guarda nada (verificado en la base) |
| F1-10 | Media | Producción | El detalle mostraba primero el voucher | Primero "Detalles del Trabajo", después el voucher |
| R6-04 | Baja | Todos | Número de orden en minúsculas en avisos del servidor ("#934802ad") | Se muestra en mayúsculas |
| R6-05 | Baja | Todos | "cambio de En terminación a Completada", "paso a Produccion", "esta lista para entrega" | "cambió", "pasó", "está lista". Solo en esas frases de estado, para no tocar usos correctos como "un cambio de material" |
| R6-06 | Baja | Caja | Aviso "Nueva orden para cotizar" | "Nueva orden en Caja" |
| R6-07 | Baja | Producción | "Area Digital" sin tilde; "Completa tus 1 archivo pendiente" | "Área Digital"; "Completa tu archivo pendiente" |
| F1-20 | Baja | Diseño | "Espera a que termine el guardado de archivos" sin que se estuviera guardando nada | El mensaje sale solo durante una subida o un guardado real |
| F3-03 | Baja | Entrega | Al devolver, dos archivos con el mismo nombre no se distinguían | Cada archivo muestra su nombre de referencia, con el área y el nombre del archivo debajo. La casilla se llama "Devolver <referencia> (<área>)" |
| R6-08 | Baja | Producción | La confirmación de retrabajo no era un diálogo accesible y su botón de cerrar no tenía nombre | `role="dialog"` con título y "Cerrar" |

## Descartados

- **F1-19 / F3-02** (casillas anunciadas como "on", botones de opción con nombre técnico) no eran defectos. Esos controles están dentro de su `<label>`, que les da el nombre correcto ("Por definir", "Yo, responsable asignado"). El "on" y "assigned_delivery" venían de la herramienta de inspección del navegador, que muestra el valor del campo. Lo confirman las pruebas, que encuentran esos controles por su nombre visible.

## Pendientes

| # | Sev. | Tema | Decisión |
|---|---|---|---|
| F1-13 | Media | Caja: en laptop el voucher queda debajo del pliegue | Va al día 7 con F1-16 (métricas compactas): son cambios de diseño de pantalla |
| F1-16 | Media | Diseño y Caja: las tarjetas de métricas ocupan media pantalla en laptop | Día 7 |
| F3-05 | Media | Entrega: un detalle abierto no refleja cambios remotos | Día 7. En esta regresión, el detalle de Diseño sí se actualizó solo |
| F1-05 | Media | `/api/files` tarda de 3 a 4 s en entregar el voucher (medido hoy en local) | Medir en producción el día 7 |
| F2-02, F2-06 | Baja | Motivo repetido en Diseño; repintado de métricas en Caja | Después de la puesta en marcha |
| R6-09 | Baja | Diseño: la tarjeta no muestra la descripción. Con varias órdenes del mismo cliente cuesta distinguirlas | Después de la puesta en marcha |

## Pruebas automáticas de extremo a extremo

El proyecto solo tiene pruebas automáticas de navegador **sin sesión iniciada**: la portada en cada vista previa y la salud de producción. Una prueba automática del flujo completo necesita iniciar sesión con cada rol, y eso exige guardar las contraseñas de las cuentas de prueba de staging como secretos de GitHub. Esa decisión es del dueño. Mientras tanto, el recorrido de hoy quedó como guion repetible en `docs/quality/guion-regresion-por-rol.md`.

## Entregables

- `docs/quality/guion-regresion-por-rol.md`: guion de 17 pasos más la revisión de textos.
- `docs/manual-por-rol.md`: manual de uso para Diseño, Caja, Producción y Entrega.

## Verificación

- En vivo, en staging: el recorrido completo de arriba, la descripción y la fecha en Caja, y el nuevo orden del detalle de Producción.
- Pruebas nuevas o ajustadas:
  - `day6-regression-contracts.test.js`
  - `spanish-text.test.js`
  - `page-production-last-file-modal.test.jsx` (flujo de una ventana)
  - `production-detail-tabs.test.jsx`
  - `production-next-action.test.js`
  - `assign-modal-*`
- No verificado en vivo, solo con pruebas: el nombre accesible de las casillas de devolución.
