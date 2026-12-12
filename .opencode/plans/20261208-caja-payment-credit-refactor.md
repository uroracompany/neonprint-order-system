# Plan: Refactorización de pagos y crédito en Caja

- **PLAN ID:** 20261208-caja-payment-credit-refactor
- **Original request:** Auditoría técnica exhaustiva del módulo de Caja y plan de refactorización; no modificar código antes de presentar el informe. Ejecución autorizada después por el usuario: “Please implement the plan.”
- **Baseline commit:** `b3e82ee094fe03dc4ff6a88b3e7d498796d36027`
- **STATUS:** READY FOR EXECUTION
- **Execution decision:** El usuario autorizó liquidar créditos sin comprobante si queda evidencia de auditoría específica, ligada atómicamente a la transacción.

## Delta material y efecto sobre la aprobación

Food Taster encontró que el wrapper previo delegaba a `settle_credit_orders_before_cashier_assignment_gate`, que a su vez ejecuta `min(ar.client_id)` en `20260901120000_simplify_credit_followup.sql`. El proyecto usa PostgreSQL 17, que no soporta `min(uuid)`. Si se conserva esa delegación, la liquidación falla en runtime antes de terminar. La migración append-only de esta tarea debe definir el cuerpo efectivo de `settle_credit_orders` y validar cliente con un agregado compatible con PG17 (por ejemplo `min(client_id::text)::uuid`) o consulta equivalente, preservando semántica de NULL y mismo cliente. No se añade esquema público.

La aprobación READY anterior queda pendiente de una nueva revisión independiente del plan actualizado. No se amplía el alcance de Caja.

### Segundo delta: continuidad de prueba, teclado y referencias de recibo

La revisión final encontró tres brechas materiales que el alcance existente puede resolver dentro de la misma página y migración task-owned:

1. El trigger lifecycle reevalúa prueba sin recibo contra `orders.updated_at`, aunque ese campo también cambia por ediciones posteriores no financieras. La nueva migración debe exigir prueba vigente al entrar en `pagado` y si cambian datos financieros mientras sigue pagado (`payment_status`, `invoice_number` o `invoice_payment`), pero no en cambios ajenos a esos campos, como avance de etapa. Cada transición nueva a `pagado` o corrección financiera debe demostrar recibo validado o prueba recién emitida; una prueba histórica no se reutiliza. Mantener locks y guards de inmutabilidad/propiedad.
2. En el `<tr>` del detalle de facturas, `onKeyDown` debe ignorar eventos cuyo target sea un control descendiente, dejando el comportamiento nativo de checkbox y botones de ver, recordar y saldar. El test debe cubrir fila y targets de cada control; una comprobación de texto global no vale.
3. Antes de escribir una liquidación, si `p_receipt_url` no es nulo ni vacío, validar esa referencia exacta con `public.quote_has_uploaded_payment_receipt(order_id, p_receipt_url)` por cada orden. Una verificación fallida rechaza el lote antes de mutar cuentas, órdenes o eventos. Si el parámetro es NULL/vacío, validar por orden el `invoice_payment` ya guardado: conservarlo únicamente si el helper canónico lo verifica para esa orden; en caso contrario limpiarlo y registrar evidencia sin comprobante. Así se mantienen recibos previos válidos y no se persisten referencias obsoletas/no verificadas.

Este segundo delta invalidó el READY previo. El delta de comprobantes queda ahora precisado: una referencia explícita no vacía se valida exactamente para todas las órdenes; NULL/vacío conserva solo referencias previamente guardadas que se verifiquen y limpia las inválidas antes de emitir prueba sin comprobante. La nueva revisión independiente confirma la revalidación de estos contratos.

### Tercer delta: folio obligatorio y continuidad en autorización de Producción

El Tester encontró dos brechas adicionales de base de datos:

1. Siempre que el trigger determine `v_requires_payment_proof`, debe requerir también `v_has_code`; un recibo verificado no exime del código de factura que exige `order_has_cashier_confirmable_payment`.
2. La definición task-owned de `authorize_order_for_production(uuid, timestamptz)` debe validar pago no-recibo usando la versión guardada en el audit event trusted, no `v_order.updated_at`, que cambia en ediciones operativas. Preservar role/assignment, stale guard, estado/archivo/bloqueo, guards y clasificación/completitud de assets, side effects y grants. El trigger seguirá exigiendo evidencia nueva al reingresar a `pagado`, por lo que autorizar Producción no abre reutilización histórica para una transición financiera.

Este delta invalidó la aprobación previa hasta su revisión independiente. El plan actualizado ahora exige código en toda ruta que requiera prueba y redefine Producción para validar la versión exacta del evento confiable, manteniendo la vigencia para la autorización operativa sin permitir su reutilización en una nueva transición financiera. La revisión independiente confirma la revalidación.

### Cuarto delta de seguridad: fallback de auditoría solo con NULL

En `authorize_order_for_production`, el fallback al evento de auditoría se permite solo cuando `orders.invoice_payment IS NULL`. Si la referencia no es NULL, se debe verificar esa referencia exacta con el helper canónico para la orden; si es inválida, fallar cerrado sin buscar eventos previos, incluso si existe prueba de un ciclo anterior con el mismo invoice. Los writers aprobados sin recibo almacenan NULL, que distingue el flujo sin comprobante del estado contradictorio de referencia inválida.

Este hallazgo invalidó la aprobación previa hasta revisión independiente. El plan actualizado exige fallback de auditoría solo con `invoice_payment IS NULL`, verificación canónica exacta para referencias no nulas y fallo cerrado antes de consultar eventos anteriores. La revisión independiente confirma que la regla evita reutilizar evidencia obsoleta cuando hay una referencia de recibo contradictoria.

## Objetivo y alcance

Restaurar asignación separada del código de factura antes del pago, mantener los controles de Caja y la inmutabilidad posterior al pago, registrar evidencia de liquidación de crédito sin comprobante dentro de la misma transacción, y corregir recuperación de errores/carga y activación por teclado. Mantener los cambios acotados al módulo Caja y sin alterar semántica monetaria ni permisos.

Plan exacto, contratos, límites y secuencia TDD están en [spec de ejecución](../runs/20261208-1429-caja-payment-credit-refactor/plan.md).

## Archivos permitidos

- `src/pages/page-quote.jsx`
- `src/components/ui/PaymentFormModal.jsx`
- `src/hooks/useQuotePayments.js` (crear solo si la extracción acotada ayuda directamente al flujo)
- `src/hooks/useQuoteCreditManagement.js` (crear solo si la extracción acotada ayuda directamente al flujo)
- Pruebas específicas de Caja/pagos/créditos bajo `src/__tests__/`
- Una migración **nueva y append-only** posterior a `20261207150249_quote_cashier_payment_without_receipt.sql`
- Evidencia del run y revisión independiente asociados a este PLAN ID

No sobrescribir el borrador de migración preexistente no rastreado `20261207150249_quote_cashier_payment_without_receipt.sql` ni otros cambios locales.

## Contratos y aceptación

1. Caja puede guardar el código de factura de una orden `Pending_Payment` mediante `quote_assign_invoice_code(uuid, text, timestamptz)`; luego registra el pago por la operación existente. El RPC de pago no cambia implícitamente el código. Se mantiene bloqueo de edición luego del pago y controles de asignación/versión.
2. `settle_credit_orders(uuid[], text, text)` conserva firma, retorno y protecciones existentes. Una liquidación sin recibo solo es válida para Caja autorizada y órdenes elegibles/asignadas; resolución de cuenta por cobrar, pago `pagado` y prueba por orden atada a la versión exacta confirman o revierten juntos.
3. Errores del RPC, respuestas obsoletas y rechazos de red restauran estado accionable, sin falso éxito ni pérdida de datos actuales. Fallo de consulta de cuentas por cobrar se distingue de resultado vacío.
4. Enter/Space en un control dentro de fila de crédito ejecuta solo ese control; teclado, foco y semántica accesible se conservan.
5. Pruebas enfocadas cubren caminos exitosos, límites, rechazo y regresión de recibo, versión, permisos y teclado.
6. El diff final incluye solo paths aprobados del run; el trabajo local ajeno permanece intacto.
7. La evidencia de pago sin recibo no caduca por cambios posteriores no financieros, pero una transición nueva a `pagado` o corrección de campos financieros exige evidencia confiable actual. No se reutiliza prueba histórica.
8. Cada recibo suministrado se valida exactamente por orden; cualquier referencia inválida rechaza el lote de forma atómica. NULL/vacío valida cualquier comprobante previamente almacenado: preserva solo el válido por orden; si no es válido, lo limpia y registra no-recibo. Los recibos válidos conservan su flujo.
9. Los controles anidados del detalle de factura conservan su activación por teclado y no disparan la navegación de fila; Enter/Space en la fila conserva su acción.
10. Toda rama que requiere prueba también exige folio no vacío, incluso con recibo válido. Tras liquidación sin recibo y actualización operativa no financiera, `authorize_order_for_production` valida la versión exacta del evento trusted y mantiene sus guards. Prueba antigua no autoriza una nueva entrada a `pagado`.
11. `authorize_order_for_production` usa la versión de auditoría únicamente cuando `invoice_payment IS NULL`. Si la referencia es no-NULL, exige validación canónica; una referencia inválida falla cerrado sin fallback a evento previo, incluso si coincide el código de factura.

## Riesgos y controles

- **Alto — seguridad e integridad de pagos:** evidencia no falsificable desde cliente, actor y orden correctos, rol y asignación revalidados, row locks, `SECURITY DEFINER` con `search_path` seguro y grants conservadores.
- **Alto — concurrencia y código de factura:** RPC separado y versión esperada; rechazo de escrituras obsoletas; regla pendiente únicamente preservada.
- **Medio — regresión del flujo:** credenciales/errores de red, batch parcialmente inválido y estados de carga; verificar rollback atómico.
- **Medio — accesibilidad:** evitar doble activación desde fila y botones anidados.
- **Bajo — arquitectura:** extracción de hooks opcional y mínima; sin refactor global ni optimizaciones no medidas.

## Plan por fases

1. **Contrato y pruebas (TDD):** inspeccionar diff vigente; escribir primero pruebas enfocadas de asignación frente a pago, evidencia/rollback/permisos, errores y teclado.
2. **Integridad de base de datos:** nueva migración append-only reimplementa el RPC existente con firma intacta; no delega al cuerpo legado incompatible; usa agregación same-client compatible con PG17 y preserva nulos/validación de cliente; registra prueba ligada a `updated_at` exacto de forma transaccional; exige folio con cualquier prueba de pago; redefine autorización de Producción para resolver versión de evento trusted solo con `invoice_payment IS NULL` y fallar cerrado ante referencia no-NULL inválida, preservando roles, assets, guards y privilegios.
3. **Flujo de pago:** acción UI separada que usa RPC de asignación existente y solo después envía el estado de pago por el RPC existente.
4. **Robustez UI:** recuperar loading/error en todos los caminos, distinguir error/empty; filtrar target en handlers de teclado tanto de fila de crédito como de invoice-detail y probar cada control; extraer hooks acotados solo si necesario.
5. **Verificación y revisión:** ejecutar pruebas dirigidas y checks obligatorios; Visual QA; Security Audit; Food Taster; Reviewer independiente.

## Verificaciones obligatorias

- Pruebas focalizadas del módulo Caja y pagos/créditos; cubrir happy path, errores, edge y regresiones.
- Contrato de migración asegura ausencia de `min(uuid)`, compatibilidad PG17, misma semántica de cliente/nulos y ausencia de delegación al cuerpo incompatible; ejecutar también contra harness PostgreSQL 17 local si existe.
- Pruebas PostgreSQL/migración de ciclo: liquidar sin comprobante, aplicar actualizaciones no financieras y avanzar estado; verificar que no caduca la prueba. Intentar transición/corrección financiera con evidencia antigua y comprobar rechazo. Probar referencia suministrada válida/inválida, lote parcialmente verificable con rollback, NULL con recibo previamente válido (preservado) y NULL con referencia guardada inválida (limpiada con evidencia no-recibo).
- Pruebas del ciclo `settle_credit_orders` → edición no financiera de Caja → `authorize_order_for_production`/avance de etapa: debe validar la versión exacta del evento trusted conservando role, assignment, stale, estado y guards de assets. Probar reentrada en `pagado` con proof antiguo (rechazo) y recibo verificado con folio vacío (rechazo).
- Pruebas de teclado enfocadas en la fila del detalle de facturas y sus targets reales: checkbox, ver, recordar y saldar.
- Prueba de autorización: con `invoice_payment IS NULL`, acepta solo el evento trusted vigente; con recibo no-NULL válido, pasa helper canónico; con referencia no-NULL inválida y evento antiguo del mismo invoice, rechaza sin fallback.
- `npm run security:check`
- `npm run lint`
- Suite completa: `npm test` o comando canónico documentado por el proyecto.
- `npm run build`
- **Visual QA:** requerido por cambios de UI; registrar en `visual-results.md`.
- **Security Audit:** requerido por migración/RPC/pagos; registrar en `security-results.md`.
- **Food Taster:** obligatorio después de Tester y especialistas; guardar `food-taster-results.md`.
- **Reviewer:** comparar solicitud, plan, evidencias y diff real. SHIP solo con Food Taster PASS.
- **Secuencia de revalidación:** Plan Reviewer revisa los cuatro deltas y emite `READY FOR EXECUTION` o `BLOCK`; este plan quedó revalidado tras la regla fail-closed de referencia de recibo. Después Coder implementa, Tester prueba PG17, folio con y sin recibo, continuidad/frescura incluyendo autorización de Producción, fallback solo con NULL, fail-closed de referencia inválida, recibos/rollback y cada target de teclado; Security Audit confirma guards/grants del RPC, trigger y autorización más atomicidad; Food Taster repite checks; Reviewer contrasta solicitud, plan actualizado, evidencia y diff. Sin evidencia para todos los hallazgos no puede emitirse SHIP.
- **Playwright:** no solicitado; no arrancar aplicación ni navegador.

## Exclusiones

Sin conversión a TypeScript, cambios monetarios, rediseño, cambios de roles, caché/paginación especulativa, optimizaciones sin medición, cambios a archivos ajenos, operaciones contra Supabase remoto/producción, despliegues ni escrituras externas. Si se necesita ampliar rutas o cambiar un invariante no autorizado, detener esa parte y elevarlo como OPEN QUESTION.

