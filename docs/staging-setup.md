# Staging: puesta en marcha (estado y pasos restantes)

Proyecto Supabase de staging: `neonprint-staging`, ref `yhnjojixrepwolpaqecq`.
Producción es otro proyecto y **nunca** se usa para desarrollo ni Preview.

## Hecho
- Esquema aplicado desde `supabase/baseline/schema.sql` y verificado con
  `npm run db:verify-staging` (42 tablas, 312 funciones, políticas, buckets…).
- 4 de 5 jobs de `pg_cron` creados (`dispatch-*` y `purge-expired-notifications-daily`).
- Producción protegida: el ruleset `Food Taster: protect main` exige PR y los checks
  `Quality checks` + `Food Taster gate` con la rama al día.

## Conexión desde una red IPv4
Usa la cadena del **Session pooler** (Dashboard → Connect → Session pooler):
`postgresql://postgres.<ref>:<contraseña codificada>@aws-N-<región>.pooler.supabase.com:5432/postgres`.
Define la variable en PowerShell sin dejar la contraseña en el historial:

```powershell
$s = Read-Host "Contraseña de staging" -AsSecureString; $p = [System.Net.NetworkCredential]::new("", $s).Password; $env:STAGING_DATABASE_URL = "postgresql://postgres.yhnjojixrepwolpaqecq:$([uri]::EscapeDataString($p))@aws-2-us-east-1.pooler.supabase.com:5432/postgres"
```

## 1. Usuarios de prueba (un usuario por rol)
```powershell
npm run db:seed-staging-users
```
Crea `<rol>@staging.neonprint.test` con contraseñas aleatorias de 24 caracteres que se
imprimen **una sola vez** en tu terminal: guárdalas en tu gestor de contraseñas. Es
idempotente (no recrea usuarios que ya existen) y se niega a ejecutarse contra producción.

## 2. Edge Functions y secretos (requiere `npx supabase login`)
```powershell
npx supabase functions deploy browser-push --project-ref yhnjojixrepwolpaqecq
npx supabase functions deploy purge-old-orders --project-ref yhnjojixrepwolpaqecq
```
Secretos propios de staging (nunca reutilices los de producción):
`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `BROWSER_PUSH_DISPATCH_TOKEN`,
`ORDER_PURGE_CRON_SECRET` y las `R2_*` del bucket de staging
(`npx supabase secrets set NOMBRE=valor --project-ref yhnjojixrepwolpaqecq`).
Detalle de Push en `docs/browser-push-setup.md`.

Vault (SQL Editor del proyecto de staging): crear `project_url`
(`https://yhnjojixrepwolpaqecq.supabase.co`), `browser_push_dispatch_token` y
`order_purge_cron_token` con `select vault.create_secret('<valor>', '<nombre>');`.
Después, el 5.º job (purga de órdenes viejas), igual que en producción pero con
los secretos de staging:

```sql
select cron.schedule('purge-old-orders-daily', '0 3 * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/purge-old-orders',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'order_purge_cron_token')),
    body := jsonb_build_object('source', 'pg_cron', 'scheduled_at', now())
  );
$$);
```

## 3. Vercel (proyecto `neonprint-order-system`, scope **Preview** solamente)
Settings → Environment Variables → marcar **solo Preview**:

| Variable | Valor |
|---|---|
| `VITE_SUPABASE_URL` / `SUPABASE_URL` | `https://yhnjojixrepwolpaqecq.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` / `SUPABASE_ANON_KEY` | clave *publishable* de staging (Project Settings → API Keys) |
| `SUPABASE_SERVICE_ROLE_KEY` | clave *secret* de staging (solo servidor, nunca `VITE_`) |
| `ENFORCE_PREVIEW_ISOLATION` | `1` |
| `STORAGE_PROVIDER`, `R2_*` | credenciales y bucket de staging (`neonprint-order-files-dev`) |

No toques las variables de **Production**. El proyecto `neonprint-order-system-food-taster`
(gate Food Taster) conserva sus valores *placeholder*: no debe apuntar a staging.
Tras guardar, vuelve a desplegar el último Preview y revisa que el build no avise
"Preview build targets the production Supabase project".

## 4. Tu máquina
En `.env.local` reemplaza las URLs y claves por las de staging y añade
`NEONPRINT_DEV_STRICT=1`. Verifica con `npm run env:check` (sin banner = correcto).

## 5. Pendiente de decisión
- Podar ramas `codex/*` ya fusionadas (borrado remoto: pide confirmación por rama).
- PR #18 ya está cerrado; su rama se conserva.
