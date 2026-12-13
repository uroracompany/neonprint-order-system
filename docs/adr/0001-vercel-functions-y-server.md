# ADR-0001: Vercel Functions delgadas que delegan en `server/`

**Estado:** Vigente

## Contexto
Algunas operaciones no pueden ejecutarse desde el navegador: usan la `service_role`
de Supabase, claves de R2, o agregan datos de varios roles (KPIs, administración de
usuarios).

## Decisión
- Cada archivo de `api/` es un punto de entrada mínimo: método, límite de peticiones
  (`server/rateLimit.js`) y llamada a un handler.
- La lógica vive en `server/*-handler.js`, que recibe dependencias por parámetro y se
  puede probar sin Vercel (`server/__tests__`).
- Se agrupan rutas relacionadas en una función (`api/profile.js` sirve seis perfiles
  con `?scope=`, y `vercel.json` conserva las URLs antiguas con rewrites).
- Todo handler que use la `service_role` valida antes el Bearer token, el perfil y el
  rol (`server/auth-middleware.js`). La autoridad es `profiles.role`.

## Consecuencias
- (+) Handlers probables y reutilizables; secretos solo en el servidor.
- (+) Menos funciones desplegadas (9 archivos en `api/`).
- (−) Algunos handlers crecieron demasiado (`kpi-data-handler.js` ≈4 250 líneas,
  `storage-gateway.js` ≈1 800); hay que dividirlos por dominio.
- (−) El `rateLimit` es en memoria por instancia, así que el límite no es global entre
  instancias de Vercel.

## Alternativas descartadas
- Lógica en el cliente con RPC únicamente: no sirve para R2 ni para operaciones
  que requieren la `service_role`.
