# Revisión independiente — Edición del formulario de Diseño

**Plan ID:** `designer-edit-modal-by-design-type-20261205`  
**VERDICT:** `READY FOR EXECUTION`  
**Alcance:** solicitud y aclaraciones del usuario, contexto de negocio, plan durable revisado, plan de ejecución y manifest. No modifica ni aprueba código.

## Hallazgos

El plan refleja la aclaración principal: Diseño reutiliza los controles presentacionales reales de “Nueva Orden”, precargados con los valores existentes y con acción “Guardar cambios”. Se quitan Material y Terminación generales del editor y del payload permitido; las especificaciones por archivo externo permanecen. Crear y Editar conservan submit, RPC y permisos separados.

Las dos brechas de la revisión anterior están resueltas:

1. **Referencias y recursos por separado.** `showDesignFilesPreview` y `showReferenceImages` son flags independientes. Crear conserva referencias visibles para ambas modalidades y muestra fuentes/preview conforme a su comportamiento actual. Editar interno desactiva ambos flags y no muestra ni serializa recursos; Editar externo los muestra y conserva las capacidades actuales. El plan de ejecución y el manifest repiten estos contratos y piden pruebas que los distingan.
2. **Migración estrictamente aditiva.** El plan prohíbe editar `20261205132917_designer_internal_edit_asset_guard.sql` y especifica crear otra migración posterior que contenga la definición completa de la RPC a partir del guard existente, preserve sus validaciones, grants y `search_path`, y agregue el rechazo de Material/Terminación generales. Así cubre tanto la secuencia donde el guard previo ya se aplicó como la secuencia local que lo aplica antes; no depende de consultar producción ni propone una mutación destructiva.

El plan de ejecución y el manifest restringen las rutas, preservan el worktree local, excluyen deploy/migración remota/Playwright y mantienen la seguridad del RPC de Diseño. Los criterios cubren regresión de Crear, detalle y Ventas, autorización, concurrencia y los modos interno/externo.

## Riesgos que quedan para la ejecución

- La nueva migración debe generarse con timestamp posterior al guard previo y probarse en una base aislada; la sintaxis/runtime SQL no queda verificada por este review.
- La extracción presentacional de `CreateOrderModal` debe evitar mover estado, handlers, validaciones, uploads o RPC. La comparación visual y responsive queda a cargo de Visual QA.
- El worktree tiene cambios previos amplios. El Coder debe respetar el baseline y limitar sus hunks a las rutas autorizadas.

Estos puntos están contemplados como pasos y controles del plan; no bloquean la ejecución.

## Dictamen

**READY FOR EXECUTION.** El plan y el manifest son coherentes con la aclaración del usuario y resuelven las dos brechas señaladas. La ejecución puede comenzar siguiendo sus rutas y handoffs; este dictamen no autoriza deploy ni aplicación remota de migraciones.
