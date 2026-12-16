# ADR-0006: Errores de red y sesión vencida se resuelven en el cliente de Supabase

**Estado:** Vigente

## Contexto
La evaluación F8 (día 4) encontró que, sin conexión, las pantallas mostraban
"TypeError: Failed to fetch" y, con el token vencido, "JWT expired". Además, una
recarga fallida no avisaba nada: la lista vieja parecía actual. Unas 60 pantallas
muestran `error.message` tal cual, así que corregirlas una a una sería lento y
volvería a romperse con cada pantalla nueva.

## Decisión
`supabaseClient.js` pasa a `createClient` un `global.fetch` propio
(`src/utils/resilientFetch.js`), que actúa solo sobre la API de datos
(`/rest/v1/`) y Storage (`/storage/v1/`):
- Un fallo de red se convierte en una respuesta 503 con código
  `NETWORK_UNAVAILABLE` y el mensaje "No hay conexión con el servidor. Revisa tu
  internet e inténtalo de nuevo.". Así llega a todas las pantallas sin cambiarlas.
- Un 401 de la API de datos por token vencido (`PGRST301`/`PGRST303` o
  "JWT expired") renueva la sesión una vez con `refreshAuthSession` y repite la
  petición. Si no se puede renovar, se llama a `expireAuthSession` (cierre local con
  el aviso "Tu sesión expiró") y la petición devuelve `SESSION_EXPIRED`. Si la
  renovación falla por falta de red, se trata como corte de red: no se cierra la sesión.
- El estado "servidor alcanzable" lo publica el mismo módulo. `ConnectionStatusBanner`
  (montado en `App.jsx`) avisa en todas las pantallas mientras el navegador está
  sin red o la última petición no llegó al servidor.
- `toUserMessage` conserva tal cual los mensajes con esos dos códigos.

Las peticiones de Auth (`/auth/v1/`) y de Edge Functions pasan sin cambios:
Auth tiene su propio manejo de errores y `adminApi.js` ya trata el 401 de las Functions.

## Consecuencias
- (+) Un solo punto corrige el mensaje de red y la sesión vencida en todos los módulos.
- (+) Una tableta que despierta con el token vencido sigue trabajando sin volver a
  iniciar sesión.
- (−) Una petición abortada se relanza tal cual. Una respuesta 503 sintética puede
  confundirse con una caída real del servidor; el código `NETWORK_UNAVAILABLE` las distingue.
- Regla: no capturar "Failed to fetch" ni "JWT expired" en pantallas nuevas; usar
  `toUserMessage(error)`.

## Alternativas descartadas
- Corregir cada pantalla: unas 60 llamadas y fácil de olvidar en las nuevas.
- Reintentos automáticos de escrituras sin red: pueden duplicar operaciones de negocio.
