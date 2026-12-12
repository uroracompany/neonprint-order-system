# Plan de ejecución — tarjetas recientes del Diseñador

- Plan ID: `designer-recent-order-cards-20261205`
- Baseline: `b3e82ee094fe03dc4ff6a88b3e7d498796d36027`
- STATUS: READY FOR EXECUTION — revalidado por revisión independiente.

## Cambios exactos
- `src/pages/page-designer.jsx`: reemplazar únicamente la tabla del panel reciente por `orders.slice(0, DESIGNER_RECENT_ORDER_LIMIT)` con límite 4. Una tarjeta semántica y keyboard-accessible abre `handleViewOrder(order)`; solo muestra cliente, ID corto y un `StatusBadge`. Actualizar el texto de cinco a cuatro. Quitar de este panel las acciones rápidas; conservar sin cambio la bandeja de gestión inferior.
- `src/css-components/page-designer.css`: estilos scoped para tarjetas rectangulares horizontales, visual plano con tokens existentes, foco visible y grid responsive 4 columnas escritorio, 2 tablet y 1 móvil.
- Skeleton específico para la sección reciente con cuatro tarjetas; conservar errores, reintento, vacío y skeleton de tabla de gestión.
- Tests focalizados: límite/orden/contenido/click/no acciones, loading de cuatro tarjetas, estados error/vacío y breakpoints. Ajustar solo `designer-loading-skeletons-contract.test.js` y añadir un contrato focal nuevo.

## Pasos
1. Actualizar/agregar el contrato antes del código y verificar RED.
2. Implementar lo mínimo conforme a los criterios del usuario.
3. Ejecutar pruebas focalizadas, ESLint de los contratos y `npm run build`; inspeccionar `git diff --check` teniendo en cuenta que los archivos clave ya estaban modificados al inicio.
4. Ejecutar visual QA estático, Food Taster independiente y Reviewer final. No abrir navegador/Playwright.

## Fuera de alcance y riesgos
Sin cambios en datos, permisos, API, BD, gestión de órdenes completa, otras secciones, deployment o migraciones. El test debe aislar el panel reciente para no confundirlo con los botones de la bandeja inferior.

## Criterios de aceptación
Hasta cuatro órdenes recientes en orden correcto; tarjeta completa abre detalle; solo cliente/ID/estado visibles; 4/2/1 columnas; foco visible; estados de carga/error/vacío conservados; Gestión de órdenes sin cambios.
