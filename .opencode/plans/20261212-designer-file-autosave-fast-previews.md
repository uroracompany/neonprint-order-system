# Plan: autoguardado solo con archivo completo + previews rápidos y fluidos

**ID:** `20261212-designer-file-autosave-fast-previews`
**STATUS: DRAFT**
**Baseline:** `cf59638`

## Solicitud original

> En el apartado de archivo el autoguardado de una configuración de archivo debe funcionar cuando el archivo está configurado en su totalidad. Segundo, el preview del archivo dura demasiado cargando: hay que buscar una manera técnicamente buena para que, sin importar el archivo, se le haga un preview rápido; quiero que la experiencia de usuario con respecto a los previews sea de la mejor calidad y fluidez posible. Haz el plan.

Plan-only: no autoriza editar código. Se ejecuta solo con un pedido explícito posterior ("ejecuta el plan 20261212-designer-file-autosave-fast-previews").

## Diagnóstico (evidencia)

### A. Autoguardado
`DesignerOrderFiles.jsx` guarda por campo: el nombre al `onBlur`, y el área/responsable al `onChange`, **aunque falten los otros campos**. La RPC `designer_configure_order_file` acepta valores parciales (sobrescribe a `null` lo no enviado), así que hoy se persisten configuraciones a medias y se dispara un evento `designer_file_configuration_changed` por cada paso. Solo `isValid` (nombre + área + responsable válido del área) decide la UI, no el guardado.

### B. Previews lentos — causas medidas/leídas
1. **Una llamada `/api/files resolve-download` por miniatura.** Cada una hace ~7 viajes secuenciales a Supabase (getUser, perfil, `order_files`, orden, acceso, estado del preview, URL firmada). Con 0,3–1 s por viaje en este entorno son 2–4 s por archivo, y con latencias intermitentes de 10–20 s.
2. **Límite de 20 req/min** en `api/files.js`: una orden con >20 miniaturas (o varias aperturas) recibe 429.
3. **Rasters:** la primera vista descarga el original completo (hasta 200 MB) a la función, lo convierte a WebP de **1600 px** y lo sube; para un recuadro de 76 px es un desperdicio y puede llegar al corte de 50 s.
4. **PDF:** pdf.js baja el PDF entero desde Storage para dibujar la página 1; el costo crece con el peso del archivo.
5. **Otros formatos** (AI, PSD, CDR, EPS, TIFF grandes, HEIC): no tienen preview (HTTP 415) → solo una etiqueta.
6. Las URLs firmadas viven 10 min y solo en memoria: al recargar o cambiar de orden se repite todo.

## Solución propuesta: «miniatura al ingreso, servida con los datos»

Principio: **no esperar a la red para pintar**. La miniatura se genera en el navegador del usuario cuando elige el archivo (el archivo ya está en memoria), se guarda una sola vez como un WebP diminuto (~10–25 KB) y se entrega junto con la consulta de archivos de la orden, sin firmas ni llamadas extra.

### Parte 1 — Autoguardado solo con configuración completa (independiente, sin BD)
- `save` solo se invoca cuando el valor resultante cumple `isValid` (nombre no vacío, área activa, responsable válido del área). Aplica a `onBlur` del nombre, cambio de área y cambio de responsable.
- Ediciones incompletas viven como **borrador local** con el estado neutro «Completa nombre, área y responsable para guardar» (no error en rojo hasta que el usuario intente enviar a Caja).
- Un archivo ya guardado que se edita hacia incompleto **no se sobrescribe**: se conserva el último estado válido en servidor y la fila muestra «Cambios sin guardar» con acción «Descartar».
- El estado «Guardado» solo aparece si lo persistido es completo; «Guardando…» y «Reintentar» se mantienen.
- Sin migración: el cambio es de cliente. (Endurecer la RPC para rechazar parciales queda como mejora opcional, fuera de alcance.)
- Pruebas: nombre solo → 0 RPC; nombre+área sin responsable → 0 RPC; completo → 1 RPC; completo→vaciar nombre → 0 RPC y banner «sin guardar»; error de red → «Reintentar» conserva el borrador.

### Parte 2 — Generador de miniaturas en el cliente (sin BD)
Nuevo módulo (p. ej. `src/utils/fileThumbnail.js`) con una función única `createFileThumbnail(file) → { dataUrl, width, height, lqip, kind } | null`:
- **Imágenes (PNG/JPG/WebP/GIF/AVIF/SVG):** `createImageBitmap(file, { resizeWidth })` → canvas → WebP 320 px q≈0,8 + **LQIP** de 24 px (<1 KB) para el efecto de desenfoque progresivo. Descodificación fuera del hilo principal cuando sea posible.
- **PDF y AI con compatibilidad PDF:** pdf.js sobre el `ArrayBuffer` **local** (sin descargar nada), página 1.
- **No decodificables en navegador** (PSD, CDR, EPS, TIFF/HEIC no soportados): devuelve `null` → tarjeta tipada de calidad (icono + extensión + color por tipo), nunca un hueco ni un spinner infinito.
- Límites de seguridad/rendimiento: tope de bytes/píxeles de entrada, `AbortSignal`, tiempo máximo ~3 s, y descarte silencioso si falla.
- **Efecto inmediato:** la tarjeta «subiendo» muestra la miniatura local desde el milisegundo 0 y la conserva cuando la tarjeta real reemplaza a la de carga (sin parpadeo ni segundo spinner).

### Parte 3 — Persistencia y lectura sin viajes extra (migración + RPC)
- Nueva tabla `public.order_file_thumbnails` (`order_file_id` PK/FK → `order_files`, `order_id`, `data_url` ≤ 64 KB, `lqip` ≤ 2 KB, `width`, `height`, `source` ('client'|'backfill'), `created_at`) con **RLS de lectura equivalente a `order_files`** (mismos roles/asignados que hoy ven el archivo) y sin acceso anónimo ni a tracking público.
- RPC `set_order_file_thumbnail(p_order_id, p_order_file_id, p_data_url, p_lqip, p_width, p_height)` (`security definer`, `search_path=''`): valida rol/acceso con las mismas reglas que subir archivos de diseño, que el archivo exista y no sea `payment`, que `data_url` sea exactamente `data:image/webp;base64,` con tamaño decodificado acotado (se rechaza SVG/otros), y hace upsert.
- Se llama justo después de subir cada archivo (CreateOrderModal, EditOrderModal, drawer del diseñador) y tras **reemplazar** un archivo (regenerar). Falla no bloqueante: si no se pudo guardar, el archivo igual queda subido.
- Lectura: la consulta que ya trae los archivos de la orden añade un `select` por `order_id` a `order_file_thumbnails` (una sola consulta para todas las miniaturas). `OrderFileThumbnail` usa `dataUrl` directamente: **cero llamadas a `/api/files`** para miniaturas y sin expiración de URL.
- **Archivos antiguos sin miniatura (backfill perezoso):** al ser visibles (IntersectionObserver) se genera una sola vez en cliente desde el original (rasters y PDF; para PDF con Range cuando sea posible), se guarda con la RPC y queda para siempre. Concurrencia limitada a 2 y cancelable. Backfill masivo por script queda como paso opcional con dry-run.

### Parte 4 — Experiencia de usuario
- Caja de miniatura de tamaño fijo (sin saltos de layout): *esqueleto → LQIP desenfocado → nítida* con fundido de ~150 ms; si ya está en caché, aparece sin transición.
- Tarjeta tipada para formatos sin preview (icono + extensión + color), consistente con el diseño de la pestaña.
- El drawer de revisión se abre mostrando de inmediato la miniatura como marcador y carga la versión grande en segundo plano; se precalienta la URL firmada al `pointerenter`/foco del botón de la miniatura.
- Respeta `prefers-reduced-motion`; todas las imágenes con `alt` útil.
- Mantener el preview servidor (`variant=preview`) solo para el drawer; reducir de 1600 px a un tamaño acorde (p. ej. 1200 px) queda como ajuste opcional.

### Parte 5 (opcional, no incluida por defecto)
- Endpoint `resolve-download-batch` (una llamada para N archivos) y revisión del límite de 20 req/min, útil para otras vistas (Producción) que siguen usando `OrderFileThumbnail` con firmas.

## Archivos o subsistemas afectados (estimado, se revalida al ejecutar)
- `src/components/designer/DesignerOrderFiles.jsx` y su `.css` (autoguardado, estados, miniaturas).
- `src/utils/fileThumbnail.js` (nuevo), `src/hooks/usePdfThumbnail.js` (reutilizar/ajustar), `src/hooks/useSecureFileUrl.js` (sin cambios de contrato).
- `src/utils/uploadOrderAsset.js` o los puntos de subida (`CreateOrderModal.jsx`, `EditOrderModal.jsx`, `DesignerEditOrderModal.jsx`) para invocar la miniatura tras subir.
- Consulta de archivos de la orden en `src/pages/page-designer.jsx` / páginas que usan `OrderFileThumbnail` (`page-production.jsx`) — lectura de `order_file_thumbnails`.
- Nueva migración en `supabase/migrations/` (tabla, RLS, RPC) — **sin aplicarla en remoto** salvo orden explícita.
- Pruebas Vitest (componente, util, contrato de migración).

## Criterios de aceptación
1. Un archivo solo se guarda cuando nombre, área y responsable están completos; las ediciones incompletas no generan llamadas RPC ni eventos de auditoría.
2. Con miniatura almacenada, la miniatura pinta en **<150 ms** desde que se muestra la lista, con **0** llamadas a `/api/files` para miniaturas.
3. Al elegir un archivo, la miniatura local aparece **<300 ms** (imágenes ≤ 20 MB; PDFs ≤ 20 MB) y permanece sin parpadeo al terminar la subida.
4. Archivos antiguos: primera vista genera miniatura una sola vez (<2 s en PDF/imagen típicos); desde la segunda vista es instantánea.
5. Formatos no decodificables muestran la tarjeta tipada de inmediato, sin spinner indefinido ni texto de nombre roto.
6. Ningún rol sin acceso al archivo puede leer su miniatura; tracking público y anónimos sin acceso; `payment` excluido.
7. `npm run lint`, `security:check`, `build` y Vitest afectados pasan; sin regresiones en las pruebas de subida/diseñador (las ya desfasadas se reportan aparte).

## Riesgos
- **Seguridad/RLS** de la tabla y la RPC (requiere auditoría); validación estricta del `data:` URL.
- Decodificación de imágenes enormes en el navegador (memoria): topes y descarte.
- Miniatura obsoleta tras reemplazar/borrar un archivo → regenerar/cascade.
- Crecimiento de la tabla (~10–25 KB por archivo) y tamaño de la respuesta con muchos archivos.
- `pdfjs-dist` exige Node ≥22.13 en build (verificar versión en Vercel).
- Aplicar la migración en remoto es una acción explícita aparte.

## Chequeos especializados requeridos
- **Security Audit** independiente (RLS, RPC, validación de data URL, roles, tracking público).
- **Visual QA** de la pestaña Archivos (escritorio y móvil) y del paso miniatura→drawer.
- Playwright solo si se pide explícitamente.

## Cortes de entrega sugeridos
1. **S1** Autoguardado completo (rápido, sin BD).
2. **S2** Generador cliente + miniatura inmediata en la tarjeta de subida (sin BD).
3. **S3** Persistencia + lectura + backfill perezoso (migración, RPC, auditoría).
4. **S4** Pulido UX y medición (LQIP, prefetch del drawer, reduced-motion).
5. **S5** (opcional) batch de URLs / backfill masivo.
