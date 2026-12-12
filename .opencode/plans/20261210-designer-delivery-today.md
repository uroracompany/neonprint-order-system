# Plan: Fecha central de entrega en órdenes de diseñador

**PLAN ID:** `20261210-designer-delivery-today`  
**Original user request:** “En el modal de creación de orden de diseñador hay un problema con la fecha y es qe hay ordene que se entregna voy pero el sistema no me permite seleccionar como feha de entrega hoy, realetne hoy signifia cuando este dia se acabe pero no se porque el sistema no funciona entiens esto el el moda de crecion de ordenes en el apartado de diseñador.”  
**Aclaraciones confirmadas:** se selecciona hoy, pero falla al guardar; el calendario debe depender de fecha central del servidor, no de cada computadora; el alcance actual es el modal mencionado de Diseñador. Los demás roles quedan pendientes.  
**Baseline commit:** `cf59638cd441fccc07b721e7b4b3f5ac0fbc824b`  
**STATUS: DRAFT**

## Resultado esperado

Todos los empleados que creen órdenes desde el modal de Diseñador ven y validan el mismo día de negocio. Hoy en `America/Asuncion` se acepta hasta que termine el día. La fuente central es PostgreSQL; la hora configurada en el dispositivo no decide el resultado.

## Alcance

- Solicitar al servidor el día actual de `America/Asuncion` para el mínimo del selector de fecha del modo diseñador.
- Usar esa misma fecha en la validación del modal y validar nuevamente en la RPC de creación.
- Aceptar igualdad con el día central y rechazar fechas anteriores.
- Mantener fecha indefinida, control de rol, idempotencia y creación de archivos.
- Condicionar todos los cambios de UI al modo `creationMode="designer"`.

## Fuera de alcance y pendiente

- El flujo de vendedor y otros roles conserva su validación actual; la mejora compartida queda pendiente.
- No cambiar pantallas operativas de Producción, estados, transiciones, pagos ni permisos.
- No desplegar ni aplicar migraciones remotas.

## Hallazgos y diagnóstico

`src/utils/deliveryDate.js` usa `new Date()` del navegador y lo formatea en `America/Asuncion`. La conversión corrige la zona del dispositivo, pero no un reloj local adelantado o retrasado. El modal compara contra ese valor en submit; eso puede explicar que algunos empleados vean hoy como pasado. La RPC de creación inserta el valor recibido sin regla explícita de antigüedad, así que el límite hoy está en cliente. La causa se considera probable, no reproducida; la implementación deberá comprobarla con reloj de cliente simulado y pruebas de servidor.

## Diseño y archivos previstos

El modal consulta `public.designer_get_business_date() RETURNS date` al abrir y vuelve a consultarla antes de validar/enviar. Devuelve solo `(now() at time zone 'America/Asuncion')::date`, exige un perfil activo de diseñador y queda ejecutable solo para `authenticated`, con revocación a `public` y `anon`. Ante error/valor inválido, muestra alerta y reintento; no usa reloj local. Hasta cargar fecha central se bloquean el selector y el submit.

Un helper puro compara `delivery_date` con la clave de fecha central. La rama de vendedor sigue usando los helpers existentes. `OrderFormFields` añade un prop opcional `deliveryDateDisabled`, falso por defecto, para conservar las otras pantallas.

Una migración nueva, creada al ejecutar con `supabase migration new designer_authoritative_delivery_date`, valida en el wrapper `public.designer_create_order_with_file_specifications` que una fecha no vacía sea válida y no anterior al día de PostgreSQL en Asunción. Mantiene firma y delegación a `private.create_order_with_assets_as_actor`; preserva el perfil activo, rol, `auth.uid()`, `SECURITY DEFINER`, `search_path`, grants, idempotencia y atomicidad. No cambia el wrapper seller.

Archivos previstos:

- `src/utils/deliveryDate.js`
- `src/components/orders/CreateOrderModal.jsx`
- `src/components/orders/OrderFormFields.jsx`
- `supabase/migrations/<timestamp>_designer_authoritative_delivery_date.sql`
- `src/__tests__/delivery-date.test.js`
- `src/__tests__/create-order-modal.test.jsx`
- `src/__tests__/designer-order-creation-workflow.test.js`
- Evidencia de ejecución en `.opencode/runs/20261210T1700-designer-delivery-today/`

El plan técnico, interfaces, errores y casos límite están en [plan.md](../runs/20261210T1700-designer-delivery-today/plan.md).

## Criterios de aceptación

1. El mínimo y la validación de diseñador usan fecha del servidor convertida a `America/Asuncion`, no el reloj local.
2. Una fecha igual al día central se guarda; una fecha anterior se rechaza tanto en cliente como servidor.
3. La fecha central se refresca antes de enviar; el servidor vuelve a validarla para cubrir un cambio de día.
4. Si no hay fecha central, se comunica el error y no se usa fallback local.
5. Fecha indefinida y flujo de assets siguen funcionando.
6. El flujo seller permanece sin cambios.
7. La nueva RPC solo devuelve el día y mantiene autorización, permisos de ejecución e invariantes existentes.

## Verificaciones requeridas al ejecutar

- `npm run test -- src/__tests__/delivery-date.test.js src/__tests__/create-order-modal.test.jsx src/__tests__/designer-order-creation-workflow.test.js`
- `npm run lint`
- `npm run security:check`
- `npm run build`
- Visual QA para carga, fecha lista, error/reintento y modo estrecho.
- Security Auditor para autorización del RPC y migración `SECURITY DEFINER`.
- Food Taster y Reviewer después de las verificaciones; Playwright no solicitado.

## Riesgos

- El reloj PostgreSQL es la fuente central acordada y se interpreta en la misma zona de negocio usada por las validaciones existentes.
- El error original no se reprodujo y no se conoce su texto; la diferencia por reloj de equipos es plausible, pero la ejecución debe confirmarla.
- Las pruebas deben demostrar que los cambios no alcanzan al vendedor.

## Estado de planificación

La revisión independiente emitió `VERDICT: READY FOR EXECUTION`. `STATUS: DRAFT` se conserva hasta que el usuario revise y acepte el plan. Este plan no autoriza implementación. Para ejecutar después, pedir explícitamente: “ejecuta el plan `20261210-designer-delivery-today`”.


