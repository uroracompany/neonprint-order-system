# Revisión independiente del plan — tarjetas recientes del Diseñador

- Plan ID: `designer-recent-order-cards-20261205`
- Task ID: `20261205-designer-recent-order-cards`
- Baseline revisado: `b3e82ee094fe03dc4ff6a88b3e7d498796d36027`
- VERDICT: READY FOR EXECUTION

## Alcance y fuentes revisadas

Se revisaron el contexto de negocio, el manifest, el análisis y el plan del run, el plan durable, y las fuentes actuales en `src/pages/page-designer.jsx`, `src/css-components/page-designer.css` y los contratos de skeleton/dashboard.

El alcance es consistente con lo pedido y las decisiones confirmadas: hasta cuatro órdenes en orden reciente, tarjeta rectangular con cliente, ID corto y estado principal; toda la tarjeta abre el detalle; sin acciones rápidas; grid 4/2/1; conservar íntegra la bandeja de Gestión de órdenes ubicada inmediatamente debajo. El plan limita los cambios a la sección reciente, estilos scoped y pruebas focalizadas. No requiere cambios de datos, permisos ni backend.

## Comprobaciones contra el worktree

- La consulta actual ordena `orders` por `created_at DESC`; reutilizarla con límite cuatro conserva la definición actual de “más recientes”.
- El panel de recientes precede directamente a `pd-dashboard-orders`, que contiene las acciones completas. El plan prohíbe modificar esa sección.
- El panel conserva ramas explícitas de carga, error con reintento y vacío. El plan reemplaza el skeleton de tabla de cinco filas con cuatro skeletons de tarjeta, dejando intacto el skeleton tabular de Gestión.
- El contrato `designer-loading-skeletons-contract.test.js` todavía exige las cinco filas recientes; ajustarlo está dentro de la ruta permitida y es necesario.
- La hoja de estilos contiene reglas heredadas de `.pd-recent-item`, incluida una regla móvil que cambia dirección a columna. Conviene implementar el nuevo grid con clases nuevas y scoped a `.pd-recent-section`, evitando heredar estilos que contradigan la tarjeta horizontal o alteren el responsive.
- Para accesibilidad, la tarjeta completa debe ser un único elemento interactivo semántico (preferiblemente un `button` o enlace apropiado), con etiqueta accesible que identifique orden/cliente, foco visible y activación por Enter/Espacio. No deben anidarse botones de acciones dentro de ella.
- El estado puede seguir usando `StatusBadge` con el objeto de orden para mantener las etiquetas y normalización existentes.
- La verificación visual estática incluida en el plan cubre el cambio UI sin iniciar navegador/Playwright, que no fue solicitado.

## Riesgos y condiciones de ejecución

No hay bloqueo de plan. Durante la implementación, mantener el test separado de la bandeja inferior para que la presencia de botones de acción en Gestión no se interprete como acciones dentro de las tarjetas recientes. La revisión de CSS debe confirmar que no hay overflow cuando el cliente es largo y que los breakpoints producen exactamente 4, 2 y 1 columnas.

## Veredicto

VERDICT: READY FOR EXECUTION

La propuesta es suficientemente específica, preserva lógica y estados actuales, y acota las pruebas y archivos. Las observaciones de accesibilidad y de estilos heredados son condiciones de implementación ya cubiertas por los criterios del plan; no requieren ampliar su alcance.
