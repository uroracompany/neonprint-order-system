# Revisión independiente — Fecha central de entrega en órdenes de diseñador

VERDICT: READY FOR EXECUTION

**PLAN ID:** `20261210-designer-delivery-today`  
**Baseline:** `cf59638cd441fccc07b721e7b4b3f5ac0fbc824b`

## Veredicto

El plan está suficientemente delimitado y es implementable. Limita la interfaz al modo diseñador y el guard SQL al wrapper de creación Designer. Conserva vendedor, fecha indefinida, rol, idempotencia y escrituras de orden/archivos.

La hipótesis del reloj local encaja con la validación encontrada, pero no fue reproducida y se mantiene como hipótesis. La fecha se obtiene de PostgreSQL en `America/Asuncion`, se refresca antes de enviar y se vuelve a validar en servidor.

## Autorización y seguridad de RPC

El plan exige que la RPC de fecha solo entregue la fecha a perfiles activos con rol diseñador, y limita ejecución a `authenticated` con revocación para `public` y `anon`. Al implementar, comprobar explícitamente que la identidad proviene de `auth.uid()` y el rol de `public.profiles.role` o el helper canónico equivalente; no usar `user_metadata`. Si la función usa `SECURITY DEFINER`, fijar `search_path` seguro. Security Auditor debe revisar autorización, grants, permisos y ausencia de exposición de datos de perfil.

La validación final de fecha debe permanecer solo en `public.designer_create_order_with_file_specifications`; no modificar la rutina compartida de vendedor. La función debe aceptar el día central, rechazar solo días anteriores, conservar null/indefinido y mantener la autorización e idempotencia existentes.

## Validaciones requeridas al ejecutar

- Ejecutar las pruebas afectadas de fecha, modal designer y contrato de migración.
- Ejecutar `npm run lint`, `npm run security:check` y `npm run build`.
- Ejecutar Visual QA para carga, fecha lista, error/reintento y pantalla estrecha.
- Ejecutar Security Auditor para RPC y migración.
- Ejecutar Food Taster y Reviewer después de todas las verificaciones obligatorias.
- Playwright no fue solicitado. No aplicar migraciones en remoto ni cambiar producción.

## Supuestos

- La fuente horaria de negocio es PostgreSQL, convertida a `America/Asuncion`.
- La diferencia de relojes entre empleados es una hipótesis pendiente de reproducir; el error original no se obtuvo.
- El alcance es el modal de creación de órdenes de diseñador; vendedor y otras áreas quedan fuera.

