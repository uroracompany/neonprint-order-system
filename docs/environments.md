# Entornos y promoción de cambios

Objetivo: **ningún cambio llega a producción sin haber pasado antes por un entorno
con datos aislados**, y el desarrollo diario nunca toca datos reales.

## Mapa de entornos

| Entorno | Para qué | Supabase | Vercel | Storage (R2) |
|---|---|---|---|---|
| **Local** | Desarrollo y pruebas del dev | Staging (o stack local con Docker) | `npm run dev` | `neonprint-order-files-dev` |
| **Staging** | Validar cambios y migraciones con datos sintéticos | Proyecto Supabase **separado** | Scope *Preview* | bucket de staging (dev) |
| **Producción** | Clientes reales | `dnzouxbbmkgcpyvexmoy` (host fijado en `scripts/validate-supabase-client-env.mjs`) | Scope *Production* | `neonprint-order-files-prod` |

El Food Taster ya usa un proyecto Vercel aislado con Supabase *placeholder*; eso
valida el shell público, pero **no** sustituye a un staging con base de datos real.

## Estado actual y lo que protege el repo hoy

- El build de **Production** falla si `VITE_SUPABASE_URL` no es el proyecto de producción.
- `npm run dev` ejecuta `scripts/dev-environment-guard.mjs` antes de arrancar:
  - Si `VITE_SUPABASE_URL` o `SUPABASE_URL` apuntan a producción, imprime un aviso
    visible. Con `SUPABASE_SERVICE_ROLE_KEY` presente, advierte además que los
    handlers locales de `/api` pueden modificar datos reales.
  - `NEONPRINT_DEV_STRICT=1` convierte el aviso en bloqueo.
    `ALLOW_PRODUCTION_DEV=1` reconoce una sesión excepcional deliberada.
  - `npm run env:check` ejecuta solo la verificación.
- Un build **Preview** que apunte a producción emite una advertencia.
  `ENFORCE_PREVIEW_ISOLATION=1` la convierte en error.

> **Cuando exista staging:** poner `NEONPRINT_DEV_STRICT=1` por defecto (en el
> `.env.local` de cada dev) y `ENFORCE_PREVIEW_ISOLATION=1` en el scope *Preview*
> de Vercel. Después se puede cambiar el valor por defecto del guard a "bloquear".

## Checklist para crear Staging (acciones del dueño del proyecto)

Estas acciones crean recursos o costos fuera del repo y **no** las hace el código.

1. **Supabase:** crear un proyecto nuevo (p. ej. `neonprint-staging`), misma región
   que producción. Guardar sus claves en un gestor de secretos, nunca en el repo.
2. **Esquema:** aplicar `supabase/baseline/schema.sql` con `npm run db:bootstrap-staging`
   (pasos y límites en `supabase/README.md`). Después, con la CLI enlazada al proyecto
   de staging, `npx supabase db push` para las migraciones nuevas.
   Verificar dos veces que el `project-ref` es el de staging antes de ejecutar.
3. **Auth:** configurar *Site URL* y *Redirect URLs* con el dominio de Preview;
   activar *Leaked password protection*.
4. **Datos:** usuarios y datos **sintéticos** (un usuario por rol). No copiar datos
   de producción. `supabase/seed.sql` sirve solo para el stack local; no pongas
   contraseñas conocidas en un proyecto online.
5. **Storage:** crear buckets equivalentes y usar el bucket R2 `-dev`/staging.
6. **Edge Functions y Vault:** desplegar `browser-push` y `purge-old-orders` en
   staging con sus propios secretos (VAPID, `BROWSER_PUSH_DISPATCH_TOKEN`), distintos
   de los de producción. Ver `docs/browser-push-setup.md`.
7. **Vercel:** en el proyecto, variables con alcance *Preview* apuntando a staging
   (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`,
   `SUPABASE_SERVICE_ROLE_KEY`, R2). Las de *Production* no se tocan.
8. **GitHub:** proteger `main` exigiendo los checks de Food Taster (y, cuando sea
   estable, `Migrations from scratch`).
9. **Local:** en `.env.local` usar las claves de staging y `NEONPRINT_DEV_STRICT=1`.

## Flujo de promoción

```
rama de feature ──► PR a main ──► CI (Food Taster + Migrations from scratch)
        │                                   │
        ▼                                   ▼
  Preview de Vercel (staging)        revisión + checks verdes
        │                                   │
   validar con datos sintéticos             ▼
                                     merge a main ──► Production
                                     (migraciones: aplicar en producción
                                      DESPUÉS de validarlas en staging)
```

### Migraciones (regla de oro)

1. Crear el archivo en `supabase/migrations/` con timestamp nuevo; nunca editar una
   migración ya aplicada en producción.
2. Aplicarla primero en **staging** y probar el flujo afectado.
3. Revisar el advisor de seguridad y rendimiento en staging.
4. Solo entonces aplicarla en producción, en horario de baja carga, con el plan de
   reversión escrito en el PR (migración inversa o restauración).
5. El workflow `Migrations from scratch` (manual por ahora) verificará que todo el
   historial aplica sobre una base vacía cuando se adapte `db reset` al baseline.

### Cambios sin migración

Merge a `main` → Vercel despliega a Production → `post-deploy-health` valida el
shell. Si falla, revertir el commit de merge desde GitHub.

## Variables por entorno

Ver `.env.example`. Reglas fijas: ninguna clave secreta usa prefijo `VITE_`; la
service-role solo existe en servidor; cada entorno tiene sus propios secretos.

## Stack local opcional (sin tocar ningún servicio online)

Requiere Docker Desktop encendido:

```powershell
npx supabase start
npx supabase db reset   # aplica migraciones y supabase/seed.sql
```

Usuarios del seed (solo local): `<rol>@neonprint.test`, contraseña `local-dev-only`.
El seed está envuelto para no romper `db reset` si alguna tabla cambia; si imprime
una advertencia `seed skipped`, ajusta `supabase/seed.sql`.
