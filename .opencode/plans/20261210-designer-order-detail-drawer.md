# Plan: modal de detalles del diseñador a la derecha

- **Plan ID:** 20261210-designer-order-detail-drawer
- **Solicitud original:** «En producción el modal de detalles de orden de diseñador aparece en el centro; corregirlo, igualar el icono del link de seguimiento al icono de la acción y asegurar que los detalles laterales queden a la derecha en Diseñador, Caja, Producción y Entrega».
- **Baseline commit:** `cf59638cd441fccc07b721e7b4b3f5ac0fbc824b`
- **Estado:** `DRAFT`
- **PLAYWRIGHT:** `NOT REQUIRED`

## Objetivo

Mantener el detalle de órdenes de Diseñador como el mismo modal lateral, anclado al borde derecho en escritorio y teléfonos. El botón «Link de seguimiento» del encabezado debe usar el mismo icono de enlace que la acción de seguimiento en las tarjetas. Caja, Producción y Entrega deben conservar el mismo comportamiento lateral.

## Análisis actual

- La captura adjunta de `/designer` en producción muestra el modal centrado; la persona usuaria confirma que localmente se ve normal.
- Diseñador y Producción usan el `Modal` compartido de `CreateOrderModal.jsx`. Su overlay combina `.ps-modal-overlay` con una clase del módulo. El CSS compartido de `.ps-modal-overlay` centra; las reglas laterales actuales tienen la misma especificidad. La diferencia de orden de reglas en el bundle de producción puede hacer que prevalezca el centrado.
- Caja define `.pq-order-detail-drawer-overlay` y Entrega `.dlv-order-drawer-overlay`; ambas reglas ya declaran `justify-content: flex-end`.
- El header del detalle de Diseñador pasa `compactIcon="paperclip"`, mientras la acción de la tarjeta usa el icono `Icons.Link` por defecto del mismo componente.
- El modal ya conserva un ancho máximo de 820 px en pantallas amplias y ocupa el ancho disponible en el breakpoint móvil. La decisión confirmada es preservar tamaño y apariencia actuales, cambiando solo la alineación al borde derecho.

## Enfoque

1. En el CSS de Diseñador, aumentar la especificidad del selector del overlay combinándolo con `.ps-modal-overlay`. Esto hace que `justify-content: flex-end` prevalezca sobre la regla base aunque cambie el orden del CSS compilado.
2. Aplicar la misma protección local al overlay del detalle de Producción, que también usa el `Modal` compartido. No cambiar la apariencia, dimensiones o animación.
3. En `page-designer.jsx`, quitar `compactIcon="paperclip"` del `OrderTrackingLink` del encabezado. El componente usará su icono de enlace por defecto, igual que la acción de la tarjeta.
4. Añadir un contrato CSS que compruebe la alineación a la derecha de Diseñador, Caja, Producción y Entrega. Ampliar las pruebas existentes del drawer de Diseñador y del icono. Ejecutar los contratos de los cuatro módulos como regresión.
5. Validar el CSS compilado para comprobar que el selector de mayor especificidad derrota el centrado base, y hacer QA visual en una vista amplia y otra estrecha.

## Archivos afectados

- `src/css-components/page-designer.css`
- `src/css-components/page-production.css`
- `src/pages/page-designer.jsx`
- `src/__tests__/designer-workbench-drawer-ux.test.js`
- `src/__tests__/designer-tracker-layout.test.jsx`
- `src/__tests__/order-detail-drawer-alignment.test.js` (nuevo contrato para los cuatro módulos)

Pruebas de regresión que se ejecutarán sin cambios previstos:

- `src/__tests__/quote-order-detail-ux.test.jsx`
- `src/__tests__/delivery-unified-workbench.test.jsx`

## Criterios de aceptación

- En Diseñador, el detalle queda pegado a la derecha en escritorio y pantallas estrechas; conserva el tamaño actual apropiado al viewport.
- La alineación de Diseñador y Producción se mantiene aunque la regla base `.ps-modal-overlay` aparezca después en el CSS compilado.
- Caja y Entrega siguen usando sus paneles laterales derechos.
- El icono de «Link de seguimiento» del detalle es igual al de la acción de seguimiento en la tarjeta.
- No cambian el contenido del modal, permisos, navegación, cierre, foco, acciones ni datos.
- Pasan las pruebas afectadas y de regresión, `npm run lint` y `npm run build`; el QA visual confirma ambos tamaños.

## Riesgos y límites

La causa exacta del bundle publicado aún no se ha confirmado leyendo el CSS desplegado. La diferencia de especificidad observada en fuente puede explicar que el orden de CSS cambie el resultado; elevar la especificidad local elimina esa dependencia. No se modifican permisos, datos, RPC, migraciones ni despliegues en este plan.

## Verificaciones obligatorias al ejecutar

- Tester: caso normal de apertura/cierre, vista estrecha y regresiones de Caja, Producción y Entrega.
- Visual QA: misma comparación de posición en Diseñador a ancho amplio y estrecho; revisar al menos un consumidor más del modal compartido.
- Food Taster: ejecutar los controles de calidad requeridos después de Tester y Visual QA.
- Reviewer: comparar solicitud, plan, evidencias y diff final.
- Seguridad y Playwright: no requeridos por el alcance actual; Playwright solo si la persona usuaria lo solicita.

