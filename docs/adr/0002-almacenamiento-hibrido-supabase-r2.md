# ADR-0002: Almacenamiento híbrido Supabase + Cloudflare R2

**Estado:** Vigente

## Contexto
Los archivos de una orden (artes, comprobantes, vistas previas) pueden ser muy
grandes. R2 se incorporó para los archivos pesados (el límite de subida de `order-docs` ya se
había subido en una migración), pero exige credenciales de servidor y no siempre está configurado.

## Decisión
- `order_files` es el registro canónico de metadatos, con una columna `provider`
  (`supabase` o `r2`).
- `STORAGE_PROVIDER` elige el destino (`server/storage-gateway.js`):
  - `supabase` (por defecto): todo en Supabase Storage.
  - `r2`: los archivos de `order-docs` van a R2.
  - `hybrid`: a R2 solo los de `order-docs` con tamaño ≥ `R2_UPLOAD_THRESHOLD_MB`.
- Los buckets `order-previews` y `payment-invoice` permanecen en Supabase.
  `payment-invoice` es privado y se sirve con URL firmada.
- Si R2 es obligatorio pero no está configurado, la subida falla de forma explícita
  (`r2_required_but_unconfigured`); no cae en silencio a Supabase.
- La lectura, borrado y reconciliación en el servidor deciden el origen según
  `provider` (`storage-gateway.js`, expuesto por `api/files.js`).

## Consecuencias
- (+) Archivos pesados fuera de Supabase sin cambiar el modelo de datos.
- (+) Staging puede funcionar solo con Supabase (`STORAGE_PROVIDER=supabase`).
- (−) Dos rutas de código a mantener y probar; el borrado y la reconciliación deben
  conocer ambos orígenes.
- (−) Las claves de R2 existen solo en el servidor; los entornos necesitan buckets
  separados (`R2_BUCKET_DEV`, `R2_BUCKET_PROD`).

## Alternativas descartadas
- Solo Supabase Storage: dejaba sin salida a los archivos muy grandes.
- Solo R2: obliga a configurar R2 en todos los entornos, incluido el local.
