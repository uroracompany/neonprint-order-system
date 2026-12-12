# Plan: Pago de Caja y facturación en un paso

**Plan ID:** `20261210-caja-one-step-payment`  
**Original user request:** “Cuando intento guardar me dice: `Para marcar la orden como pagada debes registrar el código de facturación y adjuntar un comprobante de imagen verificado.` También quiero que, si agrego el código de facturación, pueda seleccionar Pagado y guardarlo de una vez sin agregar el código por separado. Arregla el problema de Caja. Vamos con plan:plan.”  
**Decisiones confirmadas:** el código de facturación es obligatorio y se guarda en un paso con `Pagado`; ampliar la RPC existente `quote_save_cashier_payment`.  
**Baseline commit:** `b3e82ee094fe03dc4ff6a88b3e7d498796d36027`  
**STATUS: DRAFT**

## Resultado buscado

Caja ingresa el código requerido, selecciona `Pagado` y confirma una sola vez. La factura y el pago se guardan en una transacción; Caja no muestra ni requiere comprobante. Se mantiene la evidencia auditable que permite la autorización posterior a Producción.

## Alcance establecido

- Corregir el submit real de `Pagado`, actualmente dirigido a `quote_set_order_payment` y no a la RPC Caja que admite pago sin comprobante.
- Permitir enviar el código editable en el mismo submit y persistirlo junto con `Pagado` mediante `quote_save_cashier_payment`.
- Actualizar de forma acotada el trigger de factura de Caja, que hoy bloquea cualquier cambio de código si el estado resultante deja de ser `Pending_Payment`.
- Preservar roles, Caja asignada, row lock, optimistic version, transiciones, cliente de crédito, archivo/bloqueo, auditoría del pago y Production verifier.
- No modificar los otros flujos de pago y no cambiar datos/desplegar/aplicar migraciones remotas.

## Diseño confirmado

```text
Factura nueva + elegir Pagado → confirmar una vez → factura y pago atómicos
```

La UI dirige el pago ordinario de Caja `pagado` a `quote_save_cashier_payment`, pasando el código editable. `handleSaveCashierPayment` deja pasar un código nuevo no vacío solo para `pagado`; parcial/crédito siguen exigiendo que coincida con el código ya guardado. El RPC valida rol/orden/versión/transición/modo y escribe la factura solo si la asignación es `cashier`. Dentro de la misma transacción, registra el evento `invoice_code_assigned` si cambió el código, el evento versionado `cashier_paid_without_receipt` si no existe recibo verificable, actualiza factura + pago con un único `updated_at` y conserva `payment_confirmed`. Una falla revierte todo.

El guard de factura debe aceptar únicamente esa operación conjunta autorizada y auditada. No se debe confiar en un flag de sesión por sí solo ni habilitar cambios directos de factura cuando el pago ya no está pendiente.

## Hechos de contratos existentes

- `quote_assign_invoice_code` comprueba modo de asignación Caja (`order_requires_invoice_code`), orden asignada/disponible y versión, y registra `invoice_code_assigned`.
- La RPC de Caja actualmente exige que `p_invoice_number` ya sea igual a `orders.invoice_number`; no asigna un código nuevo.
- `guard_cashier_invoice_code_pending()` exige estado anterior y nuevo `Pending_Payment` cuando cambia la factura, así que debe ajustarse para el paso atómico.
- Production comprueba `cashier_paid_without_receipt` por código, actor, fuente y versión exacta.
- No se encontró verificación de unicidad del código ni índice/constraint único en la función/migraciones de asignación revisadas. Este plan no inventa unicidad. Si la unicidad global de facturas es un requisito comercial, debe confirmarse como alcance separado.
- No se verificó qué migraciones están aplicadas en la base que produjo el error.

## Archivos afectados previstos

- `src/components/ui/PaymentFormModal.jsx`
- `src/pages/page-quote.jsx`
- `supabase/migrations/<timestamp>_quote_cashier_payment_invoice_and_paid_atomic.sql` (nueva; no aplicar remotamente)
- `src/__tests__/caja-payment-no-receipt-contract.test.jsx`
- `src/__tests__/cashier-invoice-code-pending-migration.test.js`
- `src/__tests__/invoice-assignment-contract.test.js` solo si el contrato requiere ajuste
- Evidencia de etapa en `.opencode/runs/20261210T1625-caja-one-step-payment/`

Ver el plan de Planner completo en [plan.md](../runs/20261210T1625-caja-one-step-payment/plan.md) para secuencia TDD, guardas, auditoría y casos de prueba.

## Criterios de aceptación

1. Ingresar un código nuevo y confirmar `Pagado` requiere una sola acción del usuario y una única RPC de escritura.
2. El código sigue siendo obligatorio; código + pago se guardan atómicamente y solo para la asignación Caja.
3. El modal de Caja oculta completamente carga/preview de comprobante, y `Pagado` no depende de imagen.
4. Se conserva el evento de factura cuando el código cambia y la evidencia versionada del pago sin recibo; Producción acepta únicamente la evidencia válida de la versión vigente.
5. Se conservan autorización, asignación, archivo/bloqueo, versión, transiciones y protecciones financieras existentes.
6. Ante validaciones fallidas no quedan factura, pago ni eventos parciales.
7. Los flujos de parcial/crédito, corrección, resolución parcial y asignación de Ventas mantienen sus caminos existentes.
8. La prevalidación de `handleSaveCashierPayment` solo acepta un código distinto al persistido para el caso `pagado`; parcial y crédito conservan el requisito del código ya guardado.

## Riesgos y límites

- La excepción al trigger de bloqueo de factura debe ser mínima y validarse mediante el contexto de la llamada autorizada más la evidencia auditada; un GUC solo no alcanza como autorización.
- La base remota no fue consultada; no se puede afirmar que el despliegue ya contenga la migración local previa.
- No se halló unicidad de código existente. Crear esa regla ahora cambiaría el contrato y requiere alcance comercial separado.
- Conservar cambios locales existentes; el baseline incluye muchas modificaciones ajenas a esta tarea.

## Pruebas y controles requeridos al ejecutar

- TDD en `caja-payment-no-receipt-contract.test.jsx`: modal de una acción; ruta UI a la RPC Caja con código editable; ausencia de segunda RPC; regresión parcial/crédito.
- SQL/UI contratos de Caja, guard de código y asignación: nuevas factura + `pagado`, factura ya existente + `pagado`, ausencia de código, mode seller, actor/rol/asignación inválidos, estado/archivo/bloqueo, stale version, transición inválida, errores sin escritura parcial y rechazo de mutación directa.
- Contrato de Producción: versión/factura/actor/fuente exactos y rechazo de evidencia inválida.
- `npm run test -- <tests afectados>`, `npm run lint`, `npm run security:check`, `npm run build`.
- `visual-qa` y `security-auditor`, luego Food Taster independiente y Reviewer.
- Playwright: `NOT REQUIRED`.
- No consultar producción, usar credenciales reales, ni aplicar la migración remotamente.

## Plan-only estado

Pendiente revisión independiente del Plan Reviewer. No implementar hasta que el plan reciba `VERDICT: READY FOR EXECUTION` y el usuario pida explícitamente ejecutarlo.
