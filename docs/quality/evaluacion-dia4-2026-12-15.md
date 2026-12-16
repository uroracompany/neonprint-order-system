# Evaluación día 4: permisos, sesión y errores, push y tablet (2026-12-15)

Entorno: staging (`yhnjojixrepwolpaqecq`) con las cuentas de semilla; la sesión de cada rol la abrió el dueño en su pestaña. Producción solo se consultó con lecturas.

## F7: roles y permisos

### Usuario sin sesión (anónimo)

| Prueba | Resultado |
|---|---|
| RLS activo en todas las tablas de `public` | Sí (0 tablas sin RLS) |
| Lectura anónima de 14 tablas en **producción** (órdenes, perfiles, clientes, pagos, avisos, auditorías…) | 0 filas en todas; recordatorios de crédito: permiso denegado |
| 30 funciones ejecutables por anónimo (mismas en staging y producción) | Las de indicadores fallan con "permiso denegado" al validar el rol; `current_profile_role_secure` devuelve nulo; el resto son utilidades puras sin datos |
| Buckets públicos | `order-docs` y `order-previews` (las rutas incluyen el id de la orden, no se pueden listar sin sesión); `payment-invoice` es privado |

### Usuarios con sesión (lecturas)

| Rol | Órdenes visibles (de 9) | Archivos de producción (de 10) | Avisos ajenos |
|---|---|---|---|
| Diseño / Caja | 9 | 10 | 0 |
| Productor digital | 6 | 7 | 0 |
| Productor DTF | 2 | 2 | 0 |
| Productor ploteo | 1 | 1 | 0 |
| Entrega | 4 (solo las suyas) | 5 | 0 |
| Vendedor | 0 | 0 | 0 |

### Escrituras indebidas (transacción revertida, cada rol)

| Intento | Resultado en todos los roles |
|---|---|
| Hacerse admin o cambiar el propio rol | 0 filas |
| Editar o desactivar el perfil de otro | 0 filas |
| Cambiar el estado de una orden a mano, editar o borrar órdenes | Permiso denegado |
| Crear avisos para otro usuario | Rechazado ("Cannot create notifications for another user") |
| Leer, marcar o borrar avisos ajenos | 0 filas |
| Cambiar archivos de producción a mano | Permiso denegado |
| 27 RPC de negocio con rol equivocado (Caja, Producción, Entrega, Diseño, Administración, crédito) | Todas rechazan con un mensaje claro de rol o pertenencia ("Solo Caja…", "No tienes acceso a este archivo…", "No puedes responder una devolución ajena") |

### Pantallas
Las rutas están protegidas por rol (`ProtectedRoute`). Entrega, al abrir `/production`, vuelve sola a su módulo.

Veredicto F7: **cumple**. Higiene pendiente, sin riesgo actual: revocar `EXECUTE` anónimo en las funciones de indicadores, y valorar si `order-docs` y `order-previews` deben ser privados con URL firmadas (decisión de producto).

## F8: sesión, errores y red

| Prueba | Antes | Ahora |
|---|---|---|
| "Registrar entrega" sin conexión | "TypeError: Failed to fetch" (F8-01) | "No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo." |
| Acción con la sesión vencida | "JWT expired" y la sesión seguía (F8-02) | Renueva la sesión, repite la consulta y el usuario sigue trabajando; si no se puede renovar, cierra sesión con el aviso "Tu sesión expiró" |
| "Actualizar órdenes" sin conexión | Sin ningún aviso; la lista vieja parecía actual (F8-03) | Aviso fijo en todas las pantallas: "Sin conexión con el servidor. Lo que ves puede no estar actualizado…"; desaparece al volver la conexión |

La corrección es central (ADR-0006): el cliente de Supabase usa `src/utils/resilientFetch.js` y `ConnectionStatusBanner` está montado en `App.jsx`. Cubre las unas 60 pantallas que mostraban `error.message` tal cual.

## F5: avisos y push

| Prueba | Resultado |
|---|---|
| Circuito push en staging | 1 dispositivo suscrito; 7 envíos aceptados en 7 días, 0 fallos |
| Circuito push en producción | Tarea de reintentos sana (554 ejecuciones correctas en 24 h), pero **0 dispositivos suscritos**: hoy nadie recibe push |
| Panel con permiso bloqueado | Mostraba en rojo el error en inglés del Service Worker (F5-01) → corregido: sin error cuando el permiso está bloqueado, y mensaje en español cuando sí hay permiso |
| Clic en un aviso de la campana | Solo marca como leído; no abre la orden (F5-02) |

## Tablet (768×1024 y 1024×768)

| Módulo | 768 vertical | 1024 horizontal |
|---|---|---|
| Diseño | Una columna de tarjetas a media anchura (T-01) → corregido: 2 columnas | Correcto |
| Caja | Correcto (2 columnas, detalle a pantalla completa con pie fijo) | Correcto |
| Producción | Sin desbordes; botones de estado de archivo de 34 px (T-03) → corregido: 44 px en pantallas táctiles | Correcto |
| Entrega | Una columna a media anchura (T-01) y contador "4 resultados" fuera de pantalla (T-02) → corregidos | Correcto |

Ningún módulo desborda en horizontal. Los botones de cabecera miden 40 px: aceptable, por debajo del ideal de 44.

## Defectos

| ID | Gravedad | Defecto | Estado |
|---|---|---|---|
| F8-01 | Alta | Sin conexión, las acciones muestran "TypeError: Failed to fetch" | Corregido (central, ADR-0006) |
| F8-02 | Alta | Con la sesión vencida se ve "JWT expired" y no se renueva ni se cierra la sesión | Corregido |
| F8-03 | Media | Recargar sin conexión no avisa; los datos viejos parecen actuales | Corregido (aviso global) |
| F5-01 | Media | Error técnico en inglés del Service Worker en el panel de avisos | Corregido |
| F5-02 | Media | El aviso de la campana no abre la orden | Abierto: día 5 (usabilidad) |
| F5-03 | Alta (puesta en marcha) | Ningún usuario de producción tiene push activado | Abierto: tarea de puesta en marcha (cada persona pulsa "Permitir alertas" en su equipo) |
| T-01 | Media | Diseño y Entrega a 768 px: una columna a media anchura | Corregido |
| T-02 | Baja | Entrega a 768 px: contador de resultados fuera de pantalla | Corregido |
| T-03 | Media | Producción: botones de estado de 34 px en tablet | Corregido (44 px con puntero táctil) |
| F7-01 | Baja | `EXECUTE` anónimo en funciones de indicadores (rechazan igual) | Abierto: higiene |
| F7-02 | Decisión | Archivos de órdenes en buckets públicos (rutas no listables) | Abierto: decisión del dueño |

## No verificado

- Push real de extremo a extremo (llegada al sistema y clic que abre la app): el navegador del panel no tiene servicio push. Requiere Chrome o Edge en un equipo o tablet real.
- El cierre de sesión por sesión vencida, en vivo (cubierto por pruebas unitarias con el cliente real de datos); la renovación y el reintento sí se vieron en vivo.
- Tablet física real: se usó emulación de tamaño y de puntero táctil.
