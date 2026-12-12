# Plan — Scroll de Producción y tarjetas de Entrega

- **Plan ID:** `20261208-production-scroll-delivery-card-size`
- **Task ID:** `20261208-1745-production-scroll-delivery-card-size`
- **Solicitud:** Igualar scrollbar vertical de Producción al de Diseño y ajustar las tarjetas de Entrega al rango responsive de Producción sin recortar información.
- **Page brief:** `page_6bcc029208f88191b3855033ac55cb4c`; define `.pp-content` como scrollport objetivo y paridad de tracks/min-height.
- **Baseline commit:** `b3e82ee094fe03dc4ff6a88b3e7d498796d36027`.
- **STATUS:** DRAFT

## Plan de implementación

1. **TDD RED — scrollbar vertical.** En `src/__tests__/production-unified-orders.test.js`, agregar un contrato independiente que falle inicialmente: `.pp-content` debe tener Firefox thin/colors exactos y pseudo-elementos WebKit 8px, track transparente, thumb/hover/decoración y corner de Diseño. Afirmar que las reglas apuntan únicamente a `.pp-content`, que `.pp-table-wrap.pp-workbench-list` conserva su scrollbar horizontal actual y que no se añaden reglas globales/body que habiliten overflow de página. Ejecutar el test focalizado y registrar que falla por faltar las reglas del nuevo scroll vertical, antes del CSS.
2. **TDD GREEN — scrollbar.** En `src/css-components/page-production.css`, añadir solo reglas `scrollbar-*` y `::-webkit-scrollbar*` scoped a `.pp-content`, copiando exactamente los valores de `.pd-main-wrap`/tema global de Diseño. Mantener `overflow-y:auto`, las reglas globales existentes y el bloque específico `.pp-table-wrap.pp-workbench-list` sin cambios. Reejecutar contrato.
3. **TDD RED — tamaño de Entrega.** En `src/__tests__/delivery-card-production-parity.test.jsx`, agregar contrato que falle inicialmente para grid desktop `repeat(auto-fill,minmax(280px,340px))`/gap20, max-width340 tanto de cards como skeletons, min-height212, y a <=768px una columna/gap16/min-height200. Afirmar también que reglas de tarjetas usan `min-height` y no `height` fija. Ejecutar test focalizado y registrar fallo por las dimensiones faltantes.
4. **TDD GREEN — tamaño de Entrega.** En `src/css-components/page-delivery.css`, cambiar únicamente los selectores `.dlv-orders-container` de grid, max-width de tarjetas/skeletons y `.dlv-root .pd-order-card` min-height. Dentro del breakpoint existente <=768px, aplicar una columna/gap16/min-height200 a grid, skeletons y cards. Mantener padding exterior vigente, salvo prueba concreta de overflow; nunca imponer alto fijo, `overflow:hidden` nuevo ni truncar contenido. Conservar el resto de responsividad, campos, avisos, footer y acciones.
5. Ejecutar ambos tests contractuales y los checks de lint/build/security definidos por el flujo. Visual QA verifica scroll vertical, tabla horizontal y modal/dropdown sin cambios, además de cards/skeletons desktop y <=768px con contenido condicional.

## Archivos permitidos

- `src/css-components/page-production.css`
- `src/css-components/page-delivery.css`
- `src/__tests__/production-unified-orders.test.js`
- `src/__tests__/delivery-card-production-parity.test.jsx`
- Evidencia en `.opencode/runs/20261208-1745-production-scroll-delivery-card-size/`

Los tests estaban untracked en el baseline: preservar sus contenidos preexistentes y añadir solo estos contratos CSS. Sin cambios de JSX/componentes, lógica, datos, APIs, permisos ni estilos compartidos.

## Criterios de aceptación y QA

- `.pp-content` usa en Firefox `thin/#CBD5E1 transparent` y en WebKit 8px/track transparente/thumb gradiente azul gris, hover más oscuro, borde transparente 2px/radio4/background-clip y esquina transparente.
- Scope vertical solo `.pp-content`; tabla horizontal, modales/dropdowns y scroll de página no cambian.
- Entrega usa tracks 280–340px, gap20 y min-height212 en escritorio; cards y skeletons respetan max-width340.
- A `max-width:768px`, una columna/gap16/min-height200 con padding exterior actual intacto.
- El alto es mínimo, permitiendo que descripciones, avisos, metadatos y acciones hagan crecer las tarjetas sin recorte.
- Pruebas RED/GREEN en los dos archivos autorizados; Visual QA obligatorio; Security Audit no aplica; **PLAYWRIGHT: NOT REQUIRED**.

## Riesgos y safeguards

- Preservar los hunks actuales en ambos CSS y el contenido previo de ambos tests untracked. No regenerar `baseline-status.txt`, `baseline-diff.txt` ni baseline commit.
- No tocar los selectores globales de scrollbar de Producción para evitar efectos cruzados.
- No tocar reglas de `.pp-table-wrap.pp-workbench-list`, modales ni dropdowns.
- Solo ajustar `min-height`; no fijar alturas ni alterar overflow del contenido Delivery.

## Salvaguarda de snapshots byte-for-byte de tests

Los tests listados debajo de `Archivos permitidos` ya existían sin seguimiento en el baseline; `baseline-diff.txt` no contiene su contenido. Sus copias pre-cambio y el checksum canónico están en:

- `.opencode/runs/20261208-1745-production-scroll-delivery-card-size/baseline-test-snapshots/production-unified-orders.test.js`
- `.opencode/runs/20261208-1745-production-scroll-delivery-card-size/baseline-test-snapshots/delivery-card-production-parity.test.jsx`
- `.opencode/runs/20261208-1745-production-scroll-delivery-card-size/baseline-test-snapshots/SHA256SUMS.txt`

Antes de editar los tests, Coder debe verificar cada snapshot con `Get-FileHash -Algorithm SHA256` contra `SHA256SUMS.txt` y comparar el test de trabajo con su snapshot byte por byte (hash inicial idéntico). No editar ni regenerar snapshots o checksum. Añadir únicamente los contratos CSS TDD especificados en los pasos 1 y 3; no reordenar, reformatear ni reescribir casos preexistentes. Después de editar, revisar el diff del test contra el snapshot y confirmar que cada hunk es solo el contrato planificado y que todos los casos/bytes lógicos preexistentes permanecen intactos. Registrar hashes y resultado de la comparación en evidencia del task. Si el snapshot/checksum no valida o aparece cualquier hunk no relacionado, detener la edición del test y escalar antes de continuar.