# Guion de regresión por rol

Recorrido de punta a punta que se repite antes de cada publicación importante y después de cambios en avisos, permisos o estados. Se hace en **staging**, nunca en producción, con las cuentas de prueba.

Duración aproximada: 25 minutos.

## Preparación

1. Levantar la app local contra staging (`npm run dev`; `npm run env:check` debe confirmar staging).
2. Abrir una pestaña por rol, cada una en su subdominio para que las sesiones no se mezclen:

   | Pestaña | Cuenta |
   |---|---|
   | `http://diseno.localhost:5173` | Diseño |
   | `http://caja.localhost:5173` | Caja |
   | `http://digital.localhost:5173` | Productor digital |
   | `http://dtf.localhost:5173` | Productor DTF |
   | `http://entrega.localhost:5173` | Entrega |

3. Iniciar sesión en cada pestaña.

## Flujo principal (orden con dos áreas)

Marca cada paso. Si uno falla, anota lo que viste y en qué pestaña.

| # | Rol | Acción | Resultado esperado |
|---|---|---|---|
| 1 | Diseño | Nueva orden: cliente, descripción, fecha de entrega y voucher (pegar con Ctrl+V) | "Órdenes activas" sube en 1; la tarjeta muestra "Nueva" |
| 2 | Diseño | Abrir Archivos, pegar dos archivos, poner nombre de referencia y área Digital y DTF | El responsable se elige solo si hay una sola persona en el área; "Guardado automático" |
| 3 | Diseño | Enviar a Caja | Aviso emergente "Enviada a Caja" |
| 4 | Caja | Ver la campana | Aviso "Nueva orden en Caja"; tocarlo abre la orden |
| 5 | Caja | Revisar el detalle | Se ven la descripción del trabajo y la fecha de entrega |
| 6 | Caja | Gestionar pagos: código de facturación y "Pagado"; luego "Autorizar para Producción" | Insignia "Pagado"; siguiente acción "Producción autorizada" |
| 7 | Diseño | El detalle abierto se actualiza solo; "Enviar a Producción" | Una sola ventana con el responsable de cada área ya elegido |
| 8 | Digital | Campana → abrir la orden | El detalle muestra primero la descripción y después el voucher |
| 9 | Digital | Archivos: "Marcar en terminación" y luego "Marcar completado" | El archivo queda Completado; la orden sigue en Producción |
| 10 | DTF | Su archivo: terminación y completado | Una sola ventana "Completar orden y enviar a Entrega" con la persona de Entrega |
| 11 | Entrega | Campana → abrir la orden | El detalle muestra la descripción del trabajo |
| 12 | Producción | Lista | El trabajo pendiente aparece primero; completadas y entregadas al final |

## Retrabajo

| # | Rol | Acción | Resultado esperado |
|---|---|---|---|
| 13 | Entrega | "Devolver archivos a producción", elegir el archivo DTF y escribir el motivo | Cada archivo aparece con su nombre de referencia; la orden sale de la lista de Entrega |
| 14 | DTF | Aviso "Archivo devuelto"; pasar el archivo a terminación | En Entrega la tarjeta dice "En terminación", con el botón deshabilitado y la explicación |
| 15 | DTF | Completar | Una confirmación que dice que vuelve a la misma persona de Entrega; no pide elegir |
| 16 | Entrega | Lista | Tarjeta "Regresada de Producción" con "Registrar entrega"; un solo aviso nuevo |
| 17 | Entrega | Registrar entrega: "Yo, responsable asignado" → Confirmar | Estado "Entregado" |

## Revisión de textos (en cualquier paso)

- Ningún carácter roto (`�`).
- Números de orden siempre en mayúsculas (`#934802AD`).
- Tildes en avisos: "cambió", "pasó", "está lista", "Producción", "Terminación", "revisión".
- Caja nunca aparece como "cotización" ni "cotizar".

## Variantes que se prueban por separado

- Pago parcial y crédito: deben bloquear "Registrar entrega" hasta el pago completo o la aprobación del crédito.
- Devolución de Caja a Diseño: el motivo llega a Diseño y la orden vuelve a la misma persona de Caja.
- Sin conexión: con el wifi apagado aparece el aviso "Sin conexión con el servidor" y las acciones explican el problema en español.

Última ejecución completa: 2026-12-16 (día 6), orden #934802AD en staging. Resultado en `docs/quality/evaluacion-dia6-2026-12-16.md`.
