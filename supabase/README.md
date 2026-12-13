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

`baseline/schema.sql` resuelve el arranque de un proyecto nuevo. Es el **esquema actual**
de producción (solo estructura, sin datos, sin secretos), generado el 2026-12-13 con
consultas de solo lectura al catálogo: 42 tablas, 312 funciones, 54 triggers, 110
índices, 74 políticas (public + storage), grants, 3 buckets y 11 tablas de la
publicación realtime. Se aplicó el 2026-12-13 sobre el proyecto `neonprint-staging` y
`npm run db:verify-staging` confirmó que los conteos coinciden con producción.

### Crear staging con el baseline
1. Crear el proyecto Supabase de staging y habilitar las extensiones `pg_cron`,
   `pg_net` y `supabase_vault` (Dashboard → Database → Extensions).
2. `$env:STAGING_DATABASE_URL = "<cadena de conexión de staging>"` (nunca en el repo).
   Si tu red es solo IPv4 (`getaddrinfo ENOTFOUND db.<ref>.supabase.co`), usa la cadena
   del **Session pooler** (usuario `postgres.<ref>`, host `aws-N-<región>.pooler.supabase.com`).
3. `npm run db:bootstrap-staging`. El script se niega a ejecutarse contra producción
   o contra una base que ya tenga tablas, aplica el baseline en una transacción y
   registra las migraciones existentes como ya aplicadas.
4. `npm run db:verify-staging` compara los conteos de objetos con los de producción.
5. Desde ahí, las migraciones nuevas se aplican con `supabase db push` en staging y,
   tras validarlas, en producción.

### Qué NO incluye el baseline
- Datos, usuarios de Auth y configuración de Auth (URLs de redirección, proveedores).
- Los 5 jobs de `pg_cron` (listados al final del archivo, sin sus comandos porque
  contienen URLs y secretos): recrearlos en staging con sus propios secretos.
- Secretos de Vault y de Edge Functions.
- Edge Functions (`supabase functions deploy`) y buckets de R2.

### Mantenerlo al día
Cada migración nueva cambia el esquema de producción; el baseline solo sirve para
crear entornos nuevos. Regenerarlo antes de crear un entorno nuevo o tras muchos
cambios, con `npx supabase db dump --schema-only --linked` (requiere `supabase login`
y Docker) o repitiendo las consultas de catálogo de solo lectura, y comparando contra
`supabase db diff`. Este baseline se generó por catálogo porque Docker no estaba disponible.

> `supabase db reset` local sigue sin funcionar con `migrations/` solo; para un
> stack local usa el mismo baseline con `psql` y luego las migraciones nuevas.
