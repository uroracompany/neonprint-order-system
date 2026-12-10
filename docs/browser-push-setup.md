# Configuración de notificaciones push de NeonPrint RD

El navegador debe usar HTTPS (localhost sirve para desarrollo). Las notificaciones push dependen de que el usuario permita el permiso del sitio y de que el navegador/sistema admita Web Push. NeonPrint deja la preferencia activada por defecto; si el permiso sigue pendiente, pide autorización solo cuando la persona pulsa **Permitir alertas**.

## Claves VAPID

Genera un par de claves una sola vez y guárdalo en el gestor seguro del proyecto:

```powershell
npx --yes web-push@3.6.7 generate-vapid-keys --json
```

No regeneres las claves al desplegar una versión nueva: cambiar la clave pública invalida las suscripciones creadas con la anterior.

Genera un token separado para que Postgres invoque solo el despacho de Push. No uses `SUPABASE_SERVICE_ROLE_KEY` ni una API key secreta del proyecto como token de llamada:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Configura los secretos en Supabase con los valores generados:

```powershell
supabase secrets set VAPID_PUBLIC_KEY="<clave-publica>" VAPID_PRIVATE_KEY="<clave-privada>" VAPID_SUBJECT="mailto:<correo-de-soporte>" BROWSER_PUSH_DISPATCH_TOKEN="<token-aleatorio>"
```

La migración también llama la Edge Function desde `pg_net`; guarda el mismo token bajo el nombre `browser_push_dispatch_token` en Supabase Vault y asegúrate de que Vault tenga `project_url` con la URL del proyecto. Si `project_url` ya existe, actualiza el secreto existente en vez de crear un duplicado.

## Aplicación

1. Configura los secretos de Supabase y Vault antes de activar los envíos.
2. Despliega la función desde el proyecto:

   ```powershell
   supabase functions deploy browser-push --no-verify-jwt
   ```

   `verify_jwt` se desactiva únicamente para esta función porque distingue las rutas internamente: `subscribe` y `unsubscribe` validan JWT de usuario, `dispatch` requiere el token de Vault y `config` devuelve únicamente la clave pública VAPID.
3. Aplica la migración con el flujo habitual de base de datos del proyecto. No habilites el envío hasta confirmar que los secretos existen.
4. Abre NeonPrint en HTTPS, inicia sesión y permite las notificaciones desde el control del centro de notificaciones. Si antes se negó el permiso, habilítalo desde los ajustes del navegador o sistema y vuelve a abrir NeonPrint.

Las credenciales reales no deben añadirse a `.env`, al repositorio, al navegador ni a los registros. `VAPID_PRIVATE_KEY` y `BROWSER_PUSH_DISPATCH_TOKEN` solo se usan en servidor.
