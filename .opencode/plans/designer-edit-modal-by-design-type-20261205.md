# Edición de órdenes en Diseñadores por modalidad — Implementation Plan

> **Execution:** Si se solicita implementar, seguir el flujo obligatorio del proyecto y repetir Analyst/Planner contra el worktree actual. Este documento está en `STATUS: DRAFT`; no autoriza cambios por sí solo.

**Goal:** Reutilizar el formulario de `CreateOrderModal` como formulario precargado de edición en Diseño, con los mismos estilos y controles compartidos y con el botón “Guardar cambios”; mantener edición protegida y archivos solo en el modo externo.

**Architecture:** Extraer el cuerpo presentacional de `CreateOrderModal` a un componente controlado reutilizable por creación y edición. La creación conserva exactamente validación, handlers, RPC y comportamiento; el modo edición inyecta valores existentes y guardado de cambios. El editor conserva su RPC segura y sus payloads por modalidad; una migración limita los campos editables de nivel de orden y bloquea archivos en interno.

**Tech Stack:** React 19, Vite, Supabase RPC/PostgreSQL, Vitest, CSS del proyecto.

**Spec:** Solicitud del usuario del 2026-12-05; contexto de negocio en `.opencode/context/neonprint-business-context.md`.

**Plan ID:** `designer-edit-modal-by-design-type-20261205`
**Original request (incluida aclaración):** Reutilizar el formulario de `CreateOrderModal` en modo de edición, precargado con los datos existentes y con acción “Guardar cambios”. Conservar el flujo de creación. Interno no expone ni muta archivos; externo conserva sus recursos editables. Eliminar Material y Terminación del nivel de orden en este editor; los materiales/terminaciones de cada archivo externo siguen siendo especificaciones productivas.
**Baseline commit:** `b3e82ee094fe03dc4ff6a88b3e7d498796d36027`
**Status:** `DRAFT`
**Playwright:** `NOT REQUIRED`

## Global constraints

- No alterar el flujo ni contrato de creación en `CreateOrderModal` / `designer_create_order_with_file_specifications`.
- Mantener autorización en `profiles.role`, autoría/asignación, etapa `in_Design`, estado de archivo, bloqueo operacional y comparación de `updated_at` en servidor.
- En el editor, modalidad interna no renderiza controles de archivos de diseño, preview ni referencias, y no envía claves de recursos. La creación preserva su comportamiento actual: referencias siguen visibles también para órdenes internas, mientras los controles de archivo de diseño/preview dependen de su modalidad.
- En modalidad externa, conservar solo las capacidades de recurso que ya tiene el editor de Diseño; validar tamaño/formato, catálogo, storage y manifiesto canónico.
- Reutilizar la presentación controlada del formulario de creación; no cambiar sus validaciones, estado ni RPC. El editor no incluye Material/Terminación generales; el RPC de edición completa no debe permitir alterarlos desde su payload.
- Para Diseño, facturación se muestra precargada y deshabilitada/solo lectura como en el modo de creación de diseñador; pagos, asignación, estado y campos de factura no son mutables.
- Los recursos históricos no se eliminan automáticamente. Un cambio de modalidad los conserva como referencia conforme a la regla existente.
- Preservar cambios locales ajenos al pedido; no usar producción para probar la migración ni ejecutar Playwright.

## Análisis del comportamiento actual

1. La referencia confirmada por el usuario es el formulario “Nueva Orden” (`CreateOrderModal.jsx:1106-1121,1134-1241,1362-1446`): comparte header/footer fijos, cliente y snapshots, factura de solo lectura en modo Diseño, descripción, tarjetas de tipo/mode, fecha con “Por definir”, y recursos condicionales. `.ps-create-order-modal.ps-modal-form-visual` y `page-seller.css:1611-1778` definen su presentación. Se reutilizará la capa/formulario presentacional, no el flujo de guardado/creación.
2. `EditOrderModal` de Ventas comparte cliente/orden y clases globales, pero no es la referencia visual pedida. Mantener su default/comportamiento actual; no copiar sus permisos ni su endpoint al editor de Diseño.
3. Diseño abre `DesignerEditOrderModal` desde tabla y tarjetas (`page-designer.jsx`). El modal usa una capa propia y guarda por `designer_update_full_order`; debe adoptar la clase visual de creación sin adoptar sus acciones de creación.
4. El detalle de una orden ya mantiene el flujo de gestión de archivos de Diseño: añadir, especificar o eliminar archivos de producción, referencias y preview mediante operaciones seguras. Para interno, esa sigue siendo la ubicación autorizada de archivos.
5. La creación distingue `INTERNAL_DESING` y `EXTERNAL_DESING`. Externo requiere archivo fuente con especificaciones y una imagen de orden de trabajo; referencias son adicionales. El contrato de creación queda fuera de alcance.
6. Producción y Caja consideran solo los archivos activos cuyo `design_asset_role` corresponde al modo. El cambio de modalidad previo al handoff conserva los recursos de la modalidad anterior como `reference`.

## Contrato funcional propuesto

| Estado/modalidad seleccionada | Datos generales | Archivos/recursos en este modal | Guardado |
|---|---|---|---|
| Interno, sin cambio de modalidad | Selector de cliente registrado (editable), nombre/contacto derivados readonly, factura readonly, descripción, tarjetas Normal/911, tarjeta de modo y fecha con “Por definir” | No mostrar archivos fuente, preview, referencias ni controles de especificación | Enviar cliente, descripción, tipo de orden, modalidad y fecha/null; omitir factura, `material`, `termination_type` y todas las claves/manifiestos de archivos |
| Externo | Mismos campos controlados de Nueva Orden | Mostrar recursos externos ya disponibles en edición: especificaciones activas, agregar fuentes, preview y referencias | RPC verifica vínculo/rol canónico y guarda recursos externos registrados |
| Interno → externo antes del primer handoff | Se puede cambiar la modalidad según la regla ya aprobada | Al elegir externo aparece el bloque externo; requiere archivo fuente válido y preview para completar el cambio | Recursos internos anteriores quedan como `reference`; no se crea otra orden |
| Externo → interno antes del primer handoff | Campos generales y modalidad | Al elegir interno se oculta todo control de recursos | Recursos externos anteriores se conservan como referencias; no se borran |
| Orden devuelta desde Caja | Correcciones generales | Modo externo mantiene sus recursos; interno no ofrece recursos aquí | Modalidad queda bloqueada tras el primer evento `in_Quote`; se conserva status/handoff actual |

Campos protegidos: pagos, escritura de factura, asignación/responsable, estado, ownership y ficha global de `clients`. El cliente puede reasociarse a un registro existente; nombre/contacto se derivan de ese registro. La factura se muestra precargada solo lectura. Fecha null equivale a “Por definir”. No mostrar ni escribir Material/Terminación de nivel de orden; conservar las especificaciones de material y terminación por archivo externo.

## Archivos y componentes previstos

- `src/components/orders/OrderFormFields.jsx` (nuevo, presentacional y controlado)
  - Extraer del modal de creación los controles reales comunes: cliente registrado; nombre/contacto read-only; número de factura; descripción; tarjetas Normal/911; tarjetas interno/externo; fecha y “Por definir”; bloque de recursos.
  - Recursos controlados con flags independientes `showDesignFilesPreview` y `showReferenceImages`: en Crear conservar la lógica actual, con referencias visibles en interno y externo y archivos/preview según la modalidad; en Editar interno ambos flags son false y en Editar externo ambos son true.
  - Recibir `values`, `mode`, catálogos, estado/cargas/errores y callbacks por props; no ejecutar RPC, Storage ni validaciones de negocio por sí mismo.
  - En `mode="edit"`, factura read-only. El padre decide si se muestra el bloque de recursos según modalidad y políticas de Diseño.

- `src/components/orders/CreateOrderModal.jsx`
  - Renderizar el nuevo `OrderFormFields` para la presentación del cuerpo.
  - Cambio limitado a delegar la presentación en el componente controlado compartido. Mantener intactos validaciones, estado, uploads, RPC `designer_create_order_with_file_specifications`, flujo de creación y copy funcional. Las pruebas existentes deben demostrar que crear órdenes se comporta igual.

- `src/components/orders/OrderEditModalShell.jsx`
  - Mantener el default usado por el modal de Ventas. Añadir props opcionales `stickyHeader` y `footer` y pasarlas al `Modal`, además de las props ya admitidas. No introducir lógica de permisos ni guardado.
  - Diseño usará el shell con `stickyHeader`, `hideStripe`, `className="ps-create-order-modal ps-modal-form-visual"` y footer personalizado con `.ps-form-actions`. El ancho sigue el default narrow de `Modal`; el contenido central hace scroll y el footer permanece anclado abajo, igual que Nueva Orden.

- `src/components/orders/DesignerEditOrderModal.jsx`
  - Usar `OrderFormFields` precargado con la orden y guardar mediante `designer_update_full_order`, nunca por el endpoint de creación.
  - Reusar el selector/tarjetas de cliente, Normal/911 y modalidad; mostrar factura read-only como en creación de Diseño. Mantener Nombre/Contacto read-only derivados del registro. Permitir cliente, descripción, tipo y fecha; si fecha es null, activar “Por definir”.
  - Quitar Material/Terminación generales y sus keys del payload; las especificaciones por archivo externo permanecen.
  - Poner Cancelar/Guardar cambios en el footer fijo del shell; Guardar apunta al form con `form="designer-full-order-edit-form"`.
  - Controlar recursos con props independientes `showDesignFilesPreview` y `showReferenceImages`: en edición interna ocultar ambos; en externa mostrar ambos. En `CreateOrderModal`, preservar la conducta actual: el bloque de referencias se muestra también para interna y los archivos/preview siguen su condición existente.
  - Mantener el modo interno sin inputs, listas, botones o estado editable de recursos; el submit no debe serializar activos existentes.
  - Mantener subida de activos externos a los buckets/rutas existentes, completar especificaciones y conservar errores de validación.
  - Separar `buildGeneralChanges(form)` del payload externo; en interno enviar campos generales y manifiestos vacíos sin claves de recursos.
  - Si se elige externo, precargar los recursos y especificaciones existentes y aplicar requisitos actuales de origen/especificaciones y preview. No implementar borrado de recursos que el editor actual no soporta.

- `src/components/orders/DesignerEditOrderModal.css`
  - Eliminar reglas locales que reescriben header, dimensiones/scroll, controles, tipografía o footer y que compiten con la capa de `ps-modal-form-visual`.
  - Conservar solo estilos de elementos específicos de archivos externos que no están cubiertos por las clases compartidas.

- `src/components/orders/EditOrderModal.jsx`
  - Mantener el uso default de `OrderEditModalShell` y su presentación/comportamiento actual; no aplicar `ps-modal-form-visual` ni cambiar los permisos, campos, acciones o endpoint de Ventas.

- `supabase/migrations/<timestamp posterior a 20261205132917>_designer_order_field_guard.sql` (nueva, aditiva)
  - No editar `20261205132917_designer_internal_edit_asset_guard.sql`, que puede estar aplicada. Añadir una migración posterior que redefine `designer_update_full_order` preservando todo su guard interno de archivos y agrega rechazo de las keys `material` y `termination_type` de nivel de orden.
  - La migración nueva debe ser autocontenida respecto del estado remoto: incluir la definición completa vigente de la RPC, partiendo del source de la migración previa y conservando sus guardas, más el nuevo rechazo; no consultar ni asumir qué migraciones aparecen aplicadas en producción.
  - No cambiar la RPC de detalle que actualiza campos operativos ni `material_names`/`termination_name` de `order_production_files`.
  - Mantener restricciones de rol activo, autoría y asignación, estado, archivado/bloqueo, `updated_at`, campos permitidos, cliente válido, modalidad tras primer handoff y verificación canónica en `order_files` para el caso externo.
  - En transición a interno, conservar la conversión histórica de archivos a `reference`; no eliminar objetos ni filas. Mantener grants/revoke y `search_path` seguro.
  - Verificar que el timestamp generado por Supabase CLI ordena esta migración después de `20261205132917`; no editar migraciones existentes ni aplicar nada remotamente.

- `src/utils/designerFullOrderEdit.js`
  - Añadir helpers puros para decidir visibilidad de recursos y construir payload general sin factura, Material/Terminación ni keys de archivos. Mantener elegibilidad/roles actuales.

- `src/pages/page-designer.jsx`
  - Mantener acciones de tarjeta/tabla y selección del orden. Solo adaptar props/refresco si la nueva interfaz compartida lo requiere; después de guardar, refrescar orden/detalle/lista como hoy.
  - No mover la gestión de archivos del detalle ni cambiar transiciones.

- Pruebas: añadir `src/__tests__/order-form-fields.test.jsx` para los campos/estados comunes y que Create mantiene sus handlers; ajustar `src/__tests__/designer-edit-modal-mode.test.jsx` para precarga, factura readonly, ausencia de Material/Terminación, “Por definir”, footer fijo y controles condicionales. Mantener regresión `designer-full-order-edit.test.js` y `edit-order-modal.test.jsx`.

`CreateOrderModal.jsx` es una ruta permitida únicamente para delegar el markup presentacional a `OrderFormFields`; no se modifican sus validaciones, uploads, handlers, estado de creación ni RPC. La edición reutiliza los controles reales en modo precargado, pero conserva el submit de edición propio. No cambiar políticas generales de RLS, flujos de handoff, producción, archivos de despliegue ni otras áreas.

## Plan por fases de ejecución

### Fase 1 — Fijar contratos visuales y payload

- Agregar pruebas que describan clases, props y footer visual del modal Nueva Orden aplicado a Diseño, además de ambas variantes funcionales.
- Definir en `designerFullOrderEdit.js` una función que construya cambios generales con solo cliente, tipo de orden, descripción, modalidad y fecha; excluir factura, Material/Terminación generales y URLs/preview/referencias. Probar cada ausencia.
- Guardar snapshots/contratos de comportamiento existentes de Ventas para detectar regresiones.

### Fase 2 — Reutilizar la presentación real del formulario de creación

- Extraer los campos presentacionales de Nueva Orden a `OrderFormFields`; hacer que `CreateOrderModal` los use manteniendo su validación/submit.
- Extender `OrderEditModalShell` con `stickyHeader` y `footer` opcionales; sus defaults mantienen Ventas sin cambios.
- Montar Diseño con `.ps-create-order-modal ps-modal-form-visual`, `stickyHeader`, `hideStripe` y footer `.ps-form-actions` fuera del body scrollable.
- En Diseño reutilizar los controles reales para cliente, nombre/contacto, factura readonly, descripción, tarjetas Normal/911 y modo, y fecha/“Por definir”; adaptar valores y callbacks al modo edición. La acción del footer es “Guardar cambios”, vinculada al formulario de edición.

### Fase 3 — Precargar campos y condicionar recursos

- Precargar cliente, snapshots de nombre/contacto, factura, descripción, tipo de orden, modalidad y fecha; solo snapshots y factura son readonly. El selector permite reasociar la orden a un cliente registrado, sin editar su ficha global.
- Reusar el date control y checkbox “Por definir”; null conserva su semántica actual.
- No renderizar Material/Terminación general ni permitir que la RPC los actualice.
- En interno, ocultar fuentes, preview, referencias; en externo mostrar recursos existentes y controles de archivo/especificación de creación compatibles con el flujo actual.
- No alterar el comportamiento de creación ni el editor del detalle.

### Fase 4 — Blindar el guardado

- En el cliente, enviar payload general en interno sin serializar campos de archivo y pasar arreglos vacíos para manifiestos.
- En externo, enviar la colección de activos según contrato actual y solo URL registrada bajo la orden.
- Añadir una migración aditiva posterior a `20261205132917_designer_internal_edit_asset_guard.sql` para rechazar `material`/`termination_type` generales, conservando el guard de recursos y las demás guardas de ownership, estado, rol y concurrencia; no editar el archivo previo ni asumir su estado remoto.
- Mantener recursos previos como referencias durante transición de modo; no borrar datos físicos.

### Fase 5 — Verificar integración y regresiones

- Confirmar que `page-designer.jsx` actualiza fila y detalle con el resultado real del guardado.
- Confirmar que el detalle interno continúa permitiendo la gestión operacional de archivos conforme a su permiso actual.
- Confirmar que filtro de `design_asset_role` deja activos los recursos correctos en Externo/Caja/Producción.

## Pruebas de aceptación

1. Diseño interno: el formulario compartido muestra cliente seleccionable, Nombre/Contacto/factura readonly, descripción, tarjetas Normal/911 y modo, fecha/“Por definir”; no muestra Material/Terminación generales ni recursos. Guardar conserva intactos todos los recursos y no envía claves protegidas/archivo.
2. Intento directo de RPC en interno con URLs/manifiestos no vacíos, o cualquier modo con keys generales `material`/`termination_type`: rechazo sin cambios parciales. El guard interno de recursos existente sigue activo.
3. Diseño externo: mantiene archivos activos; permite actualizar sus especificaciones, adjuntar archivo con área/material/terminación y subir/reemplazar preview o agregar referencia según soporte actual; falla con archivo inválido, incompleto o no registrado.
4. Transición interno→externo antes de Caja: muestra recursos externos y exige requisitos; una única orden conserva ID, creador, diseñador y estado.
5. Transición externo→interno: se ocultan controles y los recursos externos quedan preservados como referencias no accionables.
6. Antes/después de primer `in_Quote`: se permite cambiar modalidad solo antes; tras devolución se permiten correcciones compatibles con modo, no cambio de modalidad.
7. Usuario ajeno, diseñador no asignado, orden archivada/bloqueada, sesión/rol inactivo y `updated_at` obsoleto: rechazo en RPC.
8. Reutilización: Create y Edit montan los mismos controles presentacionales controlados; Edit inicia precargado y sustituye Crear por Guardar cambios, conservando su propia RPC. El selector de cliente actualiza solo la relación/snapshot de la orden. Crear interno mantiene referencias visibles.
9. Paridad visual: editor usa shell/clases/controles de Nueva Orden, scroll del body y footer fijo; prueba de DOM compara las clases/campos compartidos.
10. Ventas: conserva su flujo, API, campos y permisos sin regresiones.
11. Responsive: recurso externo largo no desborda; teclado, etiquetas, errores y footer accesibles.
12. Crear órdenes: pruebas confirman validación, upload y RPC actuales sin cambio funcional; las referencias permanecen visibles en interno y externo, mientras archivos/preview conservan su visibilidad actual por modalidad.

## Comandos de verificación previstos

- `npx vitest run src/__tests__/designer-edit-modal-mode.test.jsx src/__tests__/designer-full-order-edit.test.js src/__tests__/edit-order-modal.test.jsx`
- `npm run lint`
- `npm run build`
- `npm run security:check`
- `npx supabase db lint --local --fail-on error` y RPC/SQL integration tests en base aislada con baseline compatible; no producción.
- Visual QA estática y responsive; Playwright solo si se solicita expresamente.

## Impactos y riesgos

- Ampliar el shell compartido puede afectar otros consumidores; las props visuales nuevas deben ser opcionales y las pruebas de Ventas/Dashboard/Semi-Administración deben confirmar el default sin cambios.
- Una solicitud interna vieja con payload completo puede intentar reescribir archivos; la RPC debe validar modalidad final y abortar antes de cualquier mutación.
- Para una carga externa que falle después de subir objetos pero antes de registrar la RPC puede haber objetos no referenciados; aprovechar limpieza existente o registrar como tarea separada solo si se confirma que actualmente no hay compensación. No hacer limpieza amplia.
- El worktree tiene cambios locales ajenos. Antes de implementación, registrar nuevo baseline/status y no revertir ni mezclar esos cambios.
- Validación real de SQL requiere un ambiente de prueba con baseline NeonPrint; nunca ejecutar esta migración en `quality-cap-store.` ni usar producción para pruebas.

## Criterios de aceptación de plan

- Diseño reutiliza los controles presentacionales reales de Nueva Orden precargados con la orden y botón Guardar cambios; mantiene RPC/seguridad propias. El componente de creación delega presentación únicamente y conserva intacta su lógica.
- La creación conserva comportamiento, validaciones, uploads y RPC.
- Formulario interno no contiene ni envía mutaciones de archivos.
- Formulario externo conserva capacidades y validaciones existentes.
- RPC aplica igual o mayor autorización y concurrencia; no hay borrado histórico.
- Creación y detalle conservan su dueño actual para archivos.
- Pruebas cubren ambos modos, transición, retorno, permisos, concurrencia y regresión de Ventas.

## Specialist checks requeridos durante implementación

- Tester: casos de aceptación de UI, payload y SQL.
- Visual QA: comparación en anchos amplio/estrecho; sin Playwright por defecto.
- Security auditor: RPC `SECURITY DEFINER`, permisos, RLS/Storage, validación de ownership y mutación de archivos.
- Food Taster y Reviewer: workflow obligatorio del proyecto.
STATUS: DRAFT

