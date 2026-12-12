# Plan técnico — Gestión de órdenes en Panel de Diseñador

- Plan ID: `designer-orders-dashboard-20261205`
- Baseline: `b3e82ee094fe03dc4ff6a88b3e7d498796d36027`
- STATUS: READY FOR EXECUTION (revisión independiente aprobada)
- Solicitud original: «Mover la tabla que muestra todas las órdenes y sus filtros al Panel General, debajo de Órdenes recientes; conservar filtros y acciones; quitar del sidebar Mis Órdenes o acceso equivalente; no duplicar tabla ni alterar otras secciones».

## Archivos afectados
- `src/pages/page-designer.jsx`: mover sin reescribir el `<section className="pq-section">` completo de la rama orders a continuación del panel de recientes dentro del render Dashboard. Eliminar el item «Mis Órdenes», el link «Ver todas» y la rama independiente de orders. Mantener intactos JSX y callbacks de filtros, archivo, búsqueda, vistas, paginación y acciones.
- `src/css-components/page-designer.css`: añadir separación superior específica para la bandeja integrada y retirar solo reglas `.pd-main-content--orders` que queden huérfanas. Preservar el flex-wrap de filtros.
- `src/__tests__/designer-dashboard-orders.test.js`: contrato para ubicación única, menú sin acceso orders y controles/filtros/acciones conservados en Dashboard.
- `src/__tests__/designer-loading-skeletons-contract.test.js`: adaptar el límite del fragmento Dashboard para continuar validando métricas y skeleton de las cinco órdenes recientes.

## Pasos de ejecución
1. Añadir tests de contrato antes del código y ejecutar el test nuevo y el existente en rojo.
2. Reubicar la bandeja existente bajo recientes en el mismo fragment del Dashboard. Evitar duplicar su contenido o cambiar lógica.
3. Eliminar la opción lateral y enlaces que navegaban a la tab eliminada. Dejar Panel General como sección que contiene recientes y bandeja completa.
4. Aplicar el espaciado visual necesario con clase scoped; mantener breakpoints y estilos responsive de filtros y tablas/tarjetas.
5. Ejecutar pruebas focalizadas, ESLint sobre los archivos modificados y `git diff --check`; inspeccionar JSX/DOM contractual y CSS responsive sin abrir Playwright.
6. Ejecutar revisión visual estática independiente, Food Taster y Reviewer final.

## Riesgos y límites
- No cambiar consultas, estados, filtros, permisos, acciones, creación, notificaciones u otras secciones.
- Mantener la tabla resumida de recientes; solo existe una bandeja completa de gestión.
- PLAYWRIGHT: NOT REQUIRED. No se iniciará app ni automatización de navegador.
- La verificación visual se limitará a código, estructura JSX, clases CSS y breakpoints existentes.

## Criterios de aceptación
- La sección completa de órdenes se muestra justo después de «Órdenes recientes» en Panel General.
- Un único render contiene la bandeja completa; no hay enlace ni vista lateral independiente «Mis Órdenes».
- Los seis filtros (búsqueda, tipo, estado, fecha, cliente y atrasadas), filtros de estado/archivo, vista, paginación y acciones conservan sus callbacks.
- Tests focalizados y lint pasan; revisión visual no encuentra desbordamiento ni pérdida de responsive.

