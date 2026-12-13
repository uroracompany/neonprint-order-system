# Revisión independiente del plan de Caja

**Plan ID:** `20261210-caja-one-step-payment`  
**TASK_DIR:** `.opencode/runs/20261210T1625-caja-one-step-payment`  
**Baseline revisado:** `b3e82ee094fe03dc4ff6a88b3e7d498796d36027`  
**VERDICT: READY FOR EXECUTION**

## Resultado

El plan corregido resuelve el hallazgo bloqueante de la revisión anterior y define un alcance verificable, compatible con la solicitud y con los contratos locales inspeccionados. No encontré otros hallazgos que bloqueen su ejecución.

La corrección concreta está en ambos planes: `handleSaveCashierPayment` acepta un código editable normalizado y no vacío que difiere del persistido solo para `pagado`, lo pasa como `p_invoice_number` y conserva `p_expected_updated_at`; parcial/crédito mantienen igualdad estricta. También se agregan pruebas para ambas ramas. Esto elimina la prevalidación cliente que antes impedía alcanzar el RPC con factura nueva.

## Verificaciones del plan

- El camino local de `pagado` hoy va de `handleConfirmPaymentFromModal` a `handleConfirmPayment` y `quote_set_order_payment`; la RPC extendida `quote_save_cashier_payment` no lo cubre actualmente. El plan identifica y corrige ambos puntos de enrutamiento y envío de la factura editable.
- `PaymentFormModal` ya recibe el código editable y Caja oculta los controles de recibo. El plan permite el submit de factura nueva solo para `pagado`, preserva la factura obligatoria y deja intactos `correctionMode` y `productionPartialResolutionMode`.
- El plan extiende el RPC existente, mantiene el row lock, rol y asignación, optimistic version, estado/transiciones, archivo/bloqueo y validaciones de crédito. Limita la factura nueva al modo `cashier` y mantiene fuera parcial/crédito, corrección, resolución parcial y asignación de Ventas.
- El RPC debe guardar factura y pago en una transacción; registrar `invoice_code_assigned` si cambia el código y `cashier_paid_without_receipt` con source, factura final y versión común; conservar `payment_confirmed`; cualquier falla revierte la operación.
- El guard de factura conserva el bloqueo general y exige el caso combinado autorizado y auditado. El plan prohíbe explícitamente que un GUC aislado permita la operación y conserva `guard_order_financial_write_ownership()` y `enforce_invoice_assignment_lifecycle()`.
- El contrato existente de Producción ya comprueba factura, actor, source y versión de la evidencia. El plan lo conserva y agrega casos de aceptación y rechazo; no propone relajar la autorización a Producción.
- No se atribuye unicidad global a `orders.invoice_number` ni se agrega una regla de unicidad sin requisito. La incertidumbre sobre el estado remoto queda documentada, y no se autorizan consultas, migraciones ni despliegues remotos.
- El manifest incluye request original, decisiones confirmadas, baseline, alcance permitido y exclusiones. El plan lista criterios, archivos previstos, riesgos, revisiones requeridas y Playwright `NOT REQUIRED`.

## Condiciones para la etapa de ejecución

Este veredicto aprueba el plan para ejecución cuando exista una solicitud explícita del usuario. No implementé el plan ni ejecuté pruebas o SQL. En ejecución deben revalidarse worktree/base y conservarse los cambios locales previos; Tester, revisión visual, revisión de seguridad, Food Taster y Reviewer siguen siendo obligatorios según `AGENTS.md`. No debe aplicarse la migración remotamente ni consultarse producción.

## Evidencia revisada

`AGENTS.md`, `.opencode/context/neonprint-business-context.md`, manifest, análisis, investigación y plan de Planner de la corrida indicada; brief durable; `src/pages/page-quote.jsx`; `src/components/ui/PaymentFormModal.jsx`; migraciones locales `20260921143000_invoice_assignment_mode_and_cashier_guards.sql`, `20261021170709_lock_cashier_invoice_code_after_payment.sql`, `20261210152715_quote_cashier_payment_without_receipt_reaudit.sql`, `20261208160000_caja_credit_no_receipt_audit.sql`; pruebas de contrato de Caja/asignación.
