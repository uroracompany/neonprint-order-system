# Plan Reviewer — Salvaguarda de baseline y CSS de Producción/Entrega

**VERDICT: READY FOR EXECUTION**

## Fuentes revisadas

Releí `AGENTS.md`, `.opencode/context/neonprint-business-context.md`, el manifiesto, analysis y plan del run, y el plan durable `.opencode/plans/20261208-production-scroll-delivery-card-size.md`. También comprobé los snapshots y `SHA256SUMS.txt` bajo `baseline-test-snapshots/`.

## Salvaguarda de tests y baseline

- Los cuatro documentos (manifest, analysis, plan del run y plan durable) especifican que antes de editar los tests sin seguimiento se valide el SHA-256 de cada snapshot contra el checksum y que el archivo de trabajo coincida byte por byte/haga match de hash inicial.
- Los cuatro limitan las ediciones de test a los dos contratos CSS TDD ya descritos; prohíben reescribir/reformatear casos preexistentes y snapshots/checksum.
- Los cuatro requieren comparar después los hunks de cada test contra el snapshot, registrar hashes/resultados en evidencia y detenerse/escalar si el snapshot/checksum falla o aparece un hunk ajeno.
- Ejecuté solo la comprobación de lectura/hash para esta revisión: ambos snapshots coinciden con las sumas declaradas y los archivos actuales coinciden byte por byte (SHA-256 igual):
  - `production-unified-orders.test.js`: `DF680AA19E73FCC382D179777B9C42BC23406783809576D9D4263B7899A70566`
  - `delivery-card-production-parity.test.jsx`: `3434E9AE7AEEACB11C428AB36FE796CC1B7FA45F60A942A31F79C777ABA23047`
- No edité código, tests, snapshots ni checksum. El cambio futuro debe mantenerlos inmutables y aplicar el diff solo a los tests permitidos y a los dos CSS, aparte de evidencia.

## Alcance técnico

- `.pp-content` es el scrollport vertical actual (`overflow-y:auto`). El tema Firefox thin/color y las reglas WebKit 8px copiadas de Diseño pueden asignarse a `.pp-content`/pseudo-elementos específicos, sin cambiar overflow ni reglas globales, body/root, tabla horizontal, modal o dropdown. Los pseudo-elementos de `.pp-content` no seleccionan los scrollports hijos; las reglas específicas de la tabla permanecen más específicas.
- Delivery tiene selectores emparejados para `.pd-orders-grid` y `.pd-skeleton-grid`. El plan conserva ambos en escritorio y móvil, limita card/skeleton a 340px y aplica tracks 280–340px, gap20, `min-height:212px`; hasta 768px cambia ambos grids a una columna/gap16 y card mínimo200px.
- El alto sigue siendo mínimo, no fijo. No se añade overflow/recorte; descripción, avisos, metadata y acciones pueden ampliar la tarjeta. No se cambian padding externo ni reglas existentes de wrapping/campos/footer sin evidencia de necesidad.
- El scope está limitado a los dos estilos y dos contratos CSS autorizados. RED se ejecuta solo contra estas aserciones de CSS, GREEN implementa solo CSS; suites, lint/build/security y Visual QA quedan definidos, con Playwright no requerido.

La salvaguarda ahora es verificable y coincide con el límite del manifest; el plan técnico corresponde a las decisiones del brief. **READY FOR EXECUTION**.
