# Evaluación día 5: usabilidad e índices de base de datos (2026-12-15)

Entorno: staging (`yhnjojixrepwolpaqecq`) para los cambios. Producción solo se consultó con lecturas: asesor de rendimiento, `pg_stat_statements`, estadísticas de tablas y políticas RLS.

## Correcciones

| # | Módulo | Problema | Corrección |
|---|---|---|---|
| F5-02 | Diseño, Caja, Producción, Entrega | Tocar un aviso de la campana solo lo marcaba como leído; no abría la orden | El aviso abre la orden con el visor de cada módulo, la marca como leída y cierra el panel. Si la orden ya no está en la lista del usuario, el panel lo explica ("Esta orden ya no está en tu lista…") en lugar de no hacer nada. Los avisos sin orden siguen siendo texto |
| F5-04 (nuevo) | Caja | La campana de Caja no ofrecía activar las alertas del navegador y decía que el navegador no las admitía, aunque Caja sí recibe push ("orden llega a Caja") | La campana de Caja recibe el estado y las acciones de push como los demás módulos |
| F3-07 | Entrega | Durante un retrabajo, con el archivo en terminación, la tarjeta mostraba "Registrar entrega" deshabilitado sin explicar por qué | La tarjeta dice "En terminación" con un reloj, y al pasar el puntero explica "Podrás registrar la entrega cuando Producción la marque como completada". El servidor ya impedía la entrega |
| F1-17 | Producción | Las órdenes entregadas se mezclaban con el trabajo pendiente en "Activas" | Primero va el trabajo en taller, luego las completadas y al final las entregadas; dentro de cada grupo se mantiene el orden actual. Siguen en "Activas" (indicador "Entregadas · Fuera de taller" y filtro por estado sin cambios) |
| F1-18 / F2-03 | Todos | Textos sin tilde en avisos y errores del servidor ("requiere revision", "no esta disponible", "Orden en produccion", "Falta los archivos") y en etiquetas del cliente ("En produccion", "En terminacion") | Etiquetas del cliente corregidas. Los textos del servidor se corrigen al mostrarse (`src/utils/spanishText.js`, aplicado en `formatUiTerms` y en `toUserMessage`). La lista solo incluye palabras que nunca se escriben sin tilde, así que una frase correcta no cambia |

## Base de datos (producción, solo lectura)

- **Volumen actual:** 13 órdenes y 418 avisos. Ninguna consulta de los módulos operativos es lenta hoy.
- **Lo que más consume:** el sondeo de cambios de tiempo real (normal en Supabase) y los indicadores de administración, de 100 a 400 ms por llamada. Los indicadores son del módulo admin y quedan fuera de esta etapa.
- **Asesor de rendimiento:** marcaba 47 claves foráneas sin índice. Se indexaron las 7 que están en caminos frecuentes o que se revisan al borrar el registro padre:
  - suscripciones push por usuario;
  - trabajos push por suscripción;
  - archivos de producción por responsable, que la política de lectura del productor usa en cada consulta;
  - eventos de retrabajo por usuario de Entrega;
  - y las tablas hijas de la orden que se revisan al purgarla.

  Las 40 restantes son columnas de auditoría ("creado por", "anulado por") que nunca se usan como filtro.
- **Migración** `20261216190000_foreign_key_lookup_indexes.sql`: solo `create index if not exists`, sin cambios de datos ni de políticas.
  - En staging está aplicada y verificada: el asesor pasó de 47 a 40 claves sin índice y ya no aparece ninguna de las 7.
  - En producción se aplica tras el despliegue, con autorización.
- **No se cambió:**
  - Las 12 políticas RLS que el asesor sugiere reescribir con `(select auth.uid())`. Con el volumen actual no hay ganancia medible, y reescribir políticas de seguridad a una semana de salir es más riesgo que beneficio. Queda como mejora para después de la puesta en marcha.
  - Las diferencias de texto entre staging y producción en tres políticas de `order_production_files` son solo paréntesis; la lógica es la misma.

## Decisiones

| # | Decisión |
|---|---|
| F1-12 (doble clic para elegir archivos) | Se mantiene. Un clic enfoca la zona para pegar con Ctrl+V, que es el uso principal; el doble clic o Enter abre el selector, y el texto de la zona lo dice. Cambiarlo haría que cada clic para pegar abra el selector de archivos |

## Pendientes

Siguen abiertos y pasan al día 6:

| # | Severidad | Tema |
|---|---|---|
| F1-09 | Media | Producción: dos ventanas seguidas al terminar (confirmar y asignar Entrega) |
| F1-10 | Media | Producción: el voucher aparece antes que la descripción y los archivos |
| F1-13 | Media | Caja: el voucher queda debajo del pliegue en laptop |
| F1-16 | Media | Diseño y Caja: las tarjetas de métricas ocupan media pantalla en laptop |
| F3-05 | Media | Entrega: un detalle abierto no refleja cambios remotos |
| F1-19 / F2-05 / F3-02 | Baja | Accesibilidad: nombres de filtros y diálogos, casillas anunciadas como "on" |
| F2-02, F3-03, F2-06 | Baja | Motivo repetido, archivos con el mismo nombre, repintado de métricas |

## Verificación

- Pruebas nuevas:
  - `notification-center.test.jsx`: abrir la orden, orden que ya no está, avisos sin orden, y los cuatro módulos conectados y con push.
  - `spanish-text.test.js`.
  - `day5-usability-contracts.test.js`: orden de Producción y migración.
- Pruebas ajustadas: las que fijaban "En produccion"/"En terminacion" y el título del botón de Entrega.
- **No verificado en vivo:** el servidor local no estaba corriendo, y abrir la campana con cada rol exige iniciar sesión en cada pestaña. Queda para la regresión manual del día 6.
