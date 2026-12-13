# Revisión independiente del plan

**Plan ID:** `20261210-delivery-order-card-header-badges`  
**Baseline:** `b3e82ee094fe03dc4ff6a88b3e7d498796d36027`

## Hallazgos

- El alcance está limitado a la presentación de las tarjetas en `src/pages/page-delivery.jsx` y `src/css-components/page-delivery.css`. No propone cambios a datos, consultas, labels, acciones, permisos ni reglas de negocio.
- Las dos decisiones del usuario aparecen reflejadas: badges estándar de 24 px mínimo, 11 px y padding 3 px 9 px; y, en tarjetas estrechas, el grupo completo debajo de identificador y fecha, conservando los textos.
- El plan identifica el selector actual que mezcla badges de tarjeta y del drawer. Separar el override de tarjeta y conservar intacto el selector `.dlv-order-drawer .pd-detail-status-row > .pd-badge` protege la superficie excluida.
- El selector de contenedor por tarjeta es adecuado al ancho de 280–340 px que tienen las tarjetas incluso en escritorio. El plan contempla el grupo condicional de avisos y badges, wrap interno, ausencia de recorte, cascada responsive y verificación en anchos estrechos, móvil y ancho suficiente.
- Los criterios son verificables en Visual QA y mediante las pruebas focalizadas indicadas. El plan no pide Playwright ni lo vuelve requisito. No corresponde ejecutar pruebas durante esta revisión de plan.
- Se revisó el estado del worktree: existen cambios locales extensos previos, incluidos ambos archivos candidatos. El baseline y la necesidad de preservar esos cambios están registrados; la ejecución debe limitar el diff propio a la tarea.
- El plan mantiene `STATUS: DRAFT`; esta revisión no implementa ni autoriza por sí sola la ejecución.

## Validación futura requerida

- Al ejecutar el plan, comprobar la prueba focalizada de Entrega, `npm run lint`, `npm run security:check`, `npm run build` y Visual QA descritos en el plan.
- Visual QA debe cubrir tarjeta estrecha en escritorio y móvil, ancho suficiente, etiquetas largas, estado/pago solos y con ambos avisos; confirmar overflow, teclado/foco y que el tamaño del drawer no cambie.
- No se requiere Security Audit especializado ni Playwright mientras el alcance siga siendo visual y el usuario no solicite Playwright.

## Supuestos

- El usuario pide únicamente presentación de tarjetas de Entrega; la tarjeta del screenshot es la referencia visual.
- El umbral exacto de la container query se decidirá al implementar y se validará visualmente, sin cambiar la estructura de negocio.

VERDICT: READY FOR EXECUTION
