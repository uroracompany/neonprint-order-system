# Supabase: estado del esquema y migraciones

## Estructura
- `migrations/`: historial gestionado por la CLI (`supabase db push`).
- `supabase/2026*.sql` (raíz de esta carpeta): SQL **legado** de mayo-junio de 2026,
  anterior a `migrations/`. Se aplicó a mano en producción. README, comentarios del
  servidor y pruebas lo referencian por ruta, por eso **no se mueve ni se borra**
  hasta consolidar las migraciones en un único baseline versionado.
- `functions/`: Edge Functions (`browser-push`, `purge-old-orders`).
- `seed.sql`: datos sintéticos solo para el stack local.

## Baseline del esquema (para crear staging)
Ninguna migración ni SQL del repo crea las tablas base (`orders`, `profiles`, …):
la primera migración (`20260612…`) ya asume que existen. Por eso `db reset` / `db push`
sobre una base **vacía** no funciona con `migrations/` solo.

`baseline/` resuelve el arranque de un proyecto nuevo:

- `schema.sql`: la estructura de producción al 2026-12-13 (sin datos ni secretos),
  sacada con consultas de solo lectura al catálogo.
- `003-reference-data.sql`: las áreas de Producción y los plazos por etapa.
- `004-browser-push.sql`: las alertas del navegador, que producción todavía no tenía ese día.

Las migraciones posteriores al baseline (`BASELINE_LAST_VERSION`, en
`scripts/bootstrap-staging-schema.mjs`) se aplican encima, en orden. Por eso el baseline
**no hay que regenerarlo**: cada migración nueva entra sola en la próxima base que se cree.

### Crear staging con el baseline
1. Crear el proyecto Supabase de staging y habilitar las extensiones `pg_cron`,
   `pg_net` y `supabase_vault` (Dashboard → Database → Extensions).
2. `$env:STAGING_DATABASE_URL = "<cadena de conexión de staging>"` (nunca en el repo).
   Si tu red es solo IPv4 (`getaddrinfo ENOTFOUND db.<ref>.supabase.co`), usa la cadena
   del **Session pooler** (usuario `postgres.<ref>`, host `aws-N-<región>.pooler.supabase.com`).
3. `npm run db:bootstrap-staging`. El script se niega a ejecutarse contra producción
   o contra una base que ya tenga tablas. Aplica el baseline y todas las migraciones
   posteriores en una sola transacción: si algo falla, dice en qué archivo y la base
   queda vacía otra vez.
4. `npm run db:verify-staging` comprueba que no falte ninguna migración y que haya al
   menos los objetos del baseline.
5. Desde ahí, las migraciones nuevas se aplican primero en staging y, tras validarlas,
   en producción.

### Qué NO incluye el baseline
- Datos, usuarios de Auth y configuración de Auth (URLs de redirección, proveedores).
- Los 5 jobs de `pg_cron` (listados al final del archivo, sin sus comandos porque
  contienen URLs y secretos): recrearlos en staging con sus propios secretos.
- Secretos de Vault y de Edge Functions.
- Edge Functions (`supabase functions deploy`) y buckets de R2.

### Cambiar el baseline
Solo hace falta si un día se quiere acortar el historial. Al regenerarlo, cambiar también
`BASELINE_LAST_VERSION` por la última migración que ya trae.

> El stack local de la CLI (`supabase start`, `supabase db reset`) no funciona con este
> historial, porque aplica `migrations/` sin el baseline. Para desarrollar se usa staging.
