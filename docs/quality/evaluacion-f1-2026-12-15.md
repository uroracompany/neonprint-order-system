# Evaluación F1: Diseño → Caja → Producción → Entrega (piloto)

Fecha: 2026-12-15 · Entorno: staging, servidor local de desarrollo (`*.localhost:5173`), ventana 925×523 · Orden de prueba: `#A4236F4B` (cliente "Cliente Demo Uno") · Roles: Staging designer, Staging quote, Staging dtf_producer, Staging delivery.

Los tiempos se midieron en el servidor de desarrollo (Vite + funciones `/api` locales). Sirven para comparar pasos entre sí, no como cifra de producción. Las pestañas inactivas del navegador frenan sus temporizadores, así que los retrasos de tiempo real están marcados para volver a medir.

## Veredicto

**El flujo cumple los requisitos:** la orden recorrió las 6 etapas sin errores bloqueantes, con permisos, estados y pagos correctos. **No está listo para el cambio desde Monday** mientras sigan abiertos los 4 defectos de gravedad Alta: tarjeta de Producción sin identificación, asignado falso, exceso de notificaciones y vistas desactualizadas en tiempo real.

| Dimensión | Nota (1-5) | Resumen |
|---|---|---|
| Requisitos | 4 | Estados, pagos, asignaciones y permisos correctos de punta a punta |
| Velocidad percibida | 3 | Acciones de estado rápidas (107 ms a 1,4 s); crear orden 3,6 s y subir archivo 8,7 s por `/api/files` |
| Rendimiento técnico | 3 | Recargas duplicadas tras cada acción (hasta 11 peticiones) |
| Usabilidad | 3 | Excelentes avisos de "siguiente acción"; pasos repetidos y datos faltantes en Producción |
| Calidad de datos en pantalla | 2 | "Sin asignar" falso, "Vendedor" erróneo, vistas desactualizadas |
| Notificaciones | 2 | 23 para una orden; muchas por acciones propias |
| Accesibilidad | 3 | Varios botones y campos sin nombre accesible |

## Tiempos por paso

| Paso | Rol | Tiempo | Detalle |
|---|---|---|---|
| Abrir "Nueva orden" | Diseño | 227 ms | |
| Crear orden con voucher | Diseño | 3,6 s | `/api/files` 2,28 s (64 %); 4 llamadas en serie |
| Subir archivo 735 KB | Diseño | 8,7 s | `/api/files` 1,4 s + 2,5 s; orden recargada 3 veces |
| Enviar a Caja | Diseño | RPC 300 ms | |
| Abrir detalle con voucher | Caja | 1,7 s | `/api/files` 1,5 s |
| Registrar pago | Caja | 1,4 s | |
| Autorizar | Caja | inmediato | |
| Enviar a Producción | Diseño | RPC 267 ms | |
| Cambiar estado del archivo | Producción | 107 ms percibido | 11 peticiones con duplicados |
| Completar + asignar Entrega | Producción | 954 ms | |
| Registrar entrega | Entrega | 2,8 s | órdenes recargadas 2 veces (926 ms) |

## Lo que funciona bien (conservar)

- El aviso "Siguiente acción" y la barra de etapas guían cada rol (Diseño, Caja, Producción).
- El pie "Falta: …" del formulario de nueva orden.
- Las confirmaciones (toasts) son claras en todos los pasos.
- La pestaña de archivos del productor: estados, explicación de por qué no puede traspasar, confirmación del último archivo.
- El formulario de entrega preselecciona al responsable asignado.
- La tarjeta de Entrega muestra número, fecha de entrega y pago.
- Tiempo real: la autorización de Caja habilitó el botón del diseñador sin recargar.
- Arreglo de hoy verificado: pie "© 2026 NeonPrint".

## Defectos priorizados

| ID | Gravedad | Rol | Defecto | Causa / evidencia | Ajuste propuesto |
|---|---|---|---|---|---|
| F1-01 | Alta | Producción | La tarjeta no muestra número de orden, descripción ni fecha de entrega; órdenes del mismo cliente no se distinguen | Tarjeta solo con cliente, estado, diseñador, tipo, archivos | Añadir #número, fecha de entrega (resaltada si está atrasada) y descripción corta, como en Entrega |
| F1-02 | Alta | Producción | "Asignado: Sin asignar" con el archivo asignado al productor | La tarjeta lee `orders.production_id` (heredado, null); la asignación vive en `order_production_assignments` / `order_production_files.assigned_to` | Leer la asignación por área; mostrar "DTF: Staging dtf_producer" |
| F1-03 | Alta | Todos | 23 notificaciones para una orden; avisos por acciones propias (diseñador ×3, Caja ×2, productor ×2, Entrega ×1) y dos avisos casi iguales ("lista para entrega" y "completada") | Tabla `notifications` de la orden de prueba | Excluir al actor también en la bandeja (hoy solo en push); unificar "lista para entrega"/"completada"; no notificar al productor después de completar |
| F1-04 | Alta | Todos | Vistas desactualizadas: con la orden entregada, Caja mostraba "Caja · Lista para enviar" y el diseñador "Producción" durante 10-15 s; el detalle abierto en Producción seguía en "Completada" | Observado con pestañas en segundo plano | Volver a medir con la pestaña al frente; asegurar que el detalle abierto se suscribe a cambios de su orden |
| F1-05 | Media | Diseño/Caja | `/api/files` tarda 1,4-2,5 s por llamada y es el cuello de botella de crear orden, subir archivo y abrir voucher | Tiempos de red | Medir en producción (Vercel); cachear URL firmada; paralelizar business_date/sign |
| F1-06 | Media | Todos | Recargas duplicadas tras cada acción (orden ×3, equipo/historial/resumen ×2) | Lista de peticiones | Invalidar consultas una sola vez por acción (TanStack Query) |
| F1-07 | Media | Diseño | Pide de nuevo el responsable al enviar a Producción (hallazgo #17) | Modal "Asignar Producción" vacío | Preseleccionar el responsable del archivo |
| F1-08 | Media | Diseño/Producción | Con una sola persona de Caja, DTF o Entrega igual hay que elegirla (hallazgo #15) | Selects sin preselección | Preseleccionar si hay una sola opción |
| F1-09 | Media | Producción | Dos ventanas seguidas al terminar: confirmar y luego asignar Entrega | | Unir en una ventana |
| F1-10 | Media | Producción | El detalle muestra primero el voucher de pago | Orden del contenido | Priorizar descripción, fecha y archivos; voucher al final o oculto |
| F1-11 | Media | Diseño | Tarjeta: "Vendedor: Staging designer" en una orden del diseñador y "Sin archivos" con voucher (hallazgo #7) | | "Creada por"; contar voucher aparte |
| F1-12 | Media | Diseño | Zona de archivos: "doble clic para elegir" | | Un clic, como es lo habitual |
| F1-13 | Media | Caja | El voucher queda debajo del pliegue en pantallas de laptop | Detalle de Caja | Voucher visible sin desplazarse |
| F1-14 | Media | Caja | Modal de pago sin monto; "Código de facturación" sin formato ni nombre accesible (hallazgo #16) | | Decisión de negocio sobre el monto; etiqueta + ejemplo |
| F1-15 | Media | Entrega | La tarjeta se rompe con la etiqueta "Atrasada" en pantallas angostas (fecha en 4 renglones); el modal se sale por la derecha a 150 % | Pestaña ampliada a 150 % | Probar a 375/768 px y ajustar |
| F1-16 | Media | Diseño/Caja | Las 4 tarjetas de métricas ocupan toda la pantalla de laptop; la lista queda fuera de vista | Ventana 925×523 | Métricas compactas en una fila |
| F1-17 | Media | Producción | Una orden entregada sigue en la bandeja "Activas" | | Archivar automáticamente o separar |
| F1-18 | Baja | Varios | Sin tilde: "Enviada a cotizacion", "Orden en produccion", "En produccion/terminacion", "cambio de Completada"; "Falta los archivos"; fecha "15 De Diciembre De 2026" en Entrega; terminología "cotización" vs "Caja" | | Revisión de textos |
| F1-19 | Baja | Varios | Accesibilidad: 5 filtros sin nombre, casilla "Por definir" anunciada como "on", diálogos sin nombre, select de "Asignar Producción" sin nombre, confirmación final sin `role=dialog`, botones repetidos "Ver orden de Cliente Demo Uno" | Árbol de accesibilidad | Nombres accesibles y roles |
| F1-20 | Baja | Diseño | El botón de enviar deshabilitado se anuncia como "Espera a que termine el guardado de archivos" sin guardado en curso (hallazgo #5, parcial) | aria-label | Igualar al texto visible |
| F1-21 | Baja | Caja | Error de consola "An unknown error occurred when fetching the script" | Probable service worker en subdominio local | Verificar en producción |
| F1-22 | Baja | Caja | La tarjeta dice "Fecha" para la creación, no la entrega; el buscador no menciona el número de orden | | "Creada" / "Entrega"; texto de ayuda |

## Estado de los hallazgos del 2026-12-13 revisados

| # | Estado |
|---|---|
| 2 mensajes técnicos crudos | Corregido hoy en código (PR #36); no provocado en este recorrido |
| 5 mensaje del botón enviar | Parcial (F1-20) |
| 7 tarjeta "Vendedor"/"Sin archivos" | Corregido (F1-11): "Creada por" sin vendedor; insignia "+ Voucher" aparte |
| 8 notificaciones propias | Corregido (F1-03): la acción propia es solo aviso emergente; sin aviso en "Terminación"; Producción no recibe la entrega |
| 9 error 415 de vista previa | Corregido hoy; no apareció |
| 10 pie del login | Corregido y verificado |
| 15 preselección de Caja | Corregido (F1-08): se preselecciona si hay una sola persona activa del rol |
| 16 código de facturación | Corregido (F1-14): texto guía vinculado al campo. Sin monto por decisión del dueño |
| 17 responsable repetido | Corregido (F1-07): el modal trae el responsable elegido en los archivos |
| 20 carga del voucher | Abierto (F1-05): medir en producción |

F1-04 (tiempo real), medido con la pestaña al frente: la tarjeta de Caja cambia en 1,1 s y el detalle abierto en 1,7 s. Sin defecto; en segundo plano el retraso es intencional (se reconcilia al volver a la pestaña).

## No verificado

- Tiempos en producción (build real + Vercel).
- Tiempo real con todas las pestañas al frente.
- Teléfono y tableta con tamaño real (solo una pestaña ampliada a 150 %).
- Push del navegador (ningún usuario de prueba suscrito).
- Variantes: dos áreas, pago parcial o crédito, devoluciones (F2, F3, F4).

## Recomendación de orden de corrección

1. F1-01 + F1-02 (Producción identifica y asigna bien): una sola tarea de UI.
2. F1-03 (notificaciones): regla de actor en la bandeja + unificación de avisos; requiere migración.
3. F1-04 (tiempo real): medir en primer plano y corregir la suscripción del detalle.
4. F1-07, F1-08, F1-09 (menos clics): preselecciones y unir ventanas.
5. F1-05, F1-06 (velocidad): medir en producción antes de optimizar.
