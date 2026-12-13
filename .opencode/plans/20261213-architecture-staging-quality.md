# Plan draft: arquitectura, entorno de pruebas (staging) y calidad para escalar

- **PLAN_ID:** `20261213-architecture-staging-quality`
- **TASK_ID:** `20261213-architecture-quality-audit`
- **STATUS:** DRAFT
- **Solicitud original:** mapear la arquitectura del proyecto; crear una versión de prueba (staging) para que a producción solo suban cambios funcionales y buenas prácticas; mejorar calidad, arquitectura y modularización con enfoque senior/ingeniería de producto para escalar. Plan-only; sin edición hasta petición explícita de ejecución.
- **Baseline commit:** `d4168f8`
- **Evidencia:** [`analysis.md`](../runs/20261213-architecture-quality-audit/analysis.md)
- **Este documento no autoriza ninguna ejecución.**

## Objetivo

1. Que ningún cambio llegue a producción sin pasar por un entorno de pruebas con datos aislados.
2. Dejar el código en módulos con fronteras claras, pequeños y verificables, sin cambiar comportamiento de negocio.
3. Subir el nivel de calidad automatizada (tipos, cobertura, fronteras, bundle) y endurecer la base de datos.

## Decisiones que necesita del usuario antes de ejecutar

| # | Decisión | Recomendación |
|---|---|---|
| D1 | Confirmar que el proyecto Supabase `dnzoux…` es **producción** | Confirmar |
| D2 | Staging de datos: **proyecto Supabase separado** o Supabase Branching (de pago) | Proyecto separado, más barato y predecible; se siembra con datos sintéticos, nunca con datos de clientes reales |
| D3 | Dueño de acciones fuera del repo: crear proyecto Supabase/R2/Vercel env, proteger `main`, cerrar PR #18 y borrar ramas | El usuario aprueba cada una; este plan no las ejecuta solas |
| D4 | Migrar a TypeScript: gradual con `checkJs` o no | `checkJs` primero; TS por módulo nuevo |

## Fases (cada una es un PR propio, en este orden)

### Fase 1: Entornos y promoción (mayor riesgo evitado, va primero)
- Crear staging: proyecto Supabase aparte, bucket R2 de staging, variables Vercel por entorno (`Preview` → staging, `Production` → producción).
- El desarrollo local (`.env.local`) apunta a staging, no a producción. Documentar en `docs/environments.md` y en `.env.example`.
- Flujo de migraciones: la migración se aplica en staging, se valida, y luego se promueve a producción. Un job de CI verifica que `supabase/migrations` aplica limpio desde cero.
- Seed sintético reproducible (`supabase/seed.sql`) con un usuario por rol.
- Proteger `main` (checks Food Taster obligatorios) y documentar el flujo rama → preview/staging → PR → producción.
- Archivos probables: `.env.example`, `vercel.json`, `.github/workflows/*`, `docs/environments.md`, `supabase/seed.sql`, `scripts/`.
- Revisión de seguridad independiente obligatoria (secretos, claves, RLS, storage).

### Fase 1b: Baseline del esquema (hecha 2026-12-13)
- Se descubrió que el repo no crea las tablas base; se generó `supabase/baseline/schema.sql` desde el catálogo de producción (solo lectura) y `npm run db:bootstrap-staging` para aplicarlo en un staging vacío. Pendiente: primera aplicación real en staging.

### Fase 2: Higiene del repositorio (bajo riesgo)
- Eliminar las 5 copias `page-production-{tmp,tmp2,new,fixed,backup}.jsx` (verificar de nuevo que siguen sin referencias).
- Dejar de versionar `.audit-dist/`, `.opencode/deploy/`, `build-*.txt`, `test*.txt` y añadir entradas a `.gitignore`. No se reescribe el historial.
- Mover SQL legado de `supabase/*.sql` a un archivo `docs/legacy-sql/` o verificar que ya está cubierto por migraciones; no se borra sin esa verificación.
- Consolidar `db.js`, `db.cjs`, `supabaseClient.js` y `supabase-migration.sql` tras comprobar quién los importa.
- Con aprobación de D3: cerrar PR #18 y podar ramas fusionadas.

### Fase 3: Mapa de arquitectura y reglas
- `docs/architecture.md`: capas, flujos por rol, diagrama de datos, contratos API y dependencias entre módulos.
- ADRs cortos en `docs/adr/` para decisiones vigentes: Vercel Functions + `server/`, R2 híbrido, Realtime coordinador, CSS por página.
- Alinear `AGENTS.md` con las convenciones nuevas.

### Fase 4: Modularización incremental (patrón estrangulador)
Regla: un módulo por PR, **sin cambio de comportamiento**, con pruebas de caracterización antes de mover código.
- Capa de datos en `src/services/` (hoy vacío): una función por consulta/RPC, con claves de React Query en `queryKeys.js`.
- Estructura por feature: `src/features/<rol>/{components,hooks,services,styles}`.
- Orden sugerido por riesgo/valor: `page-quote` → `dashboard` → `page-designer` → `pages-seller` → `page-production` → `page-delivery`.
- Servidor: partir `kpi-data-handler.js` (4 253), `storage-gateway.js` y `seller-order-actions-handler.js` por caso de uso.
- CSS: aislar bajo la raíz de cada feature (como ya se hizo en `.pd-root`) y bajar `page-kpi.css`/`page-admin.css` a módulos por sección.

### Fase 5: Barandillas de calidad
- `tsc --checkJs` en modo permisivo, con tipos de BD generados de Supabase (`generate_typescript_types`).
- Cobertura con umbral mínimo que solo sube; presupuesto de tamaño de bundle; `dependency-cruiser` o regla ESLint de fronteras (UI no importa `supabase` directamente).
- Alinear Node entre CI (22) y Vercel (24).
- Mantener Food Taster y post-deploy health; no duplicar etapas.

### Fase 6: Endurecimiento de base de datos (se prueba primero en staging)
- Revocar `EXECUTE` a `anon`/`public` en las 17 funciones `SECURITY DEFINER` expuestas y revisar las 128 de `authenticated` por lista de permitidas.
- Fijar `search_path` en las 4 funciones señaladas; activar protección de contraseñas filtradas.
- Reemplazar `auth.uid()` por `(select auth.uid())` en las 12 políticas señaladas; fusionar políticas INSERT de `clients`.
- Índices para FKs de tablas calientes (`orders`, `order_files`, `order_production_files`) con `EXPLAIN` previo; no borrar índices "sin uso" sin ventana de observación.
- Revisión de seguridad independiente obligatoria. Sin operaciones remotas hasta que staging esté validado.

### Fase 7: Observabilidad (opcional, después de la 1)
- Reporte de errores de front y funciones, métricas de rendimiento de las pantallas críticas.

## Criterios de aceptación globales
- Ningún PR de fase mezcla fases; cada uno pasa lint, pruebas, build y Food Taster.
- Fases 2–5 no cambian el comportamiento observable; lo prueban las pruebas existentes más las de caracterización.
- Nada se aplica a producción sin pasar por staging con evidencia.
- `git diff --check` limpio y sin secretos en el diff.

## Riesgos
- **Alto:** tocar claves y entornos mal puede romper producción; mitigación: Fase 1 empieza solo con documentación y variables de Preview.
- **Alto:** revocar `EXECUTE` puede romper RPC que usa el front; mitigación: inventario de llamadas desde `src` y `server` antes de revocar, y pruebas en staging.
- **Medio:** refactor de pantallas de 2–6 k líneas; mitigación: un módulo por PR y pruebas de caracterización.
- **Medio:** el plan Supabase puede requerir costo adicional (proyecto extra o branching).
- **Bajo:** eliminar archivos aparentemente muertos; mitigación: verificar referencias dos veces.

## Fuera de alcance
- Cambios de reglas de negocio, permisos o diseño visual.
- Reescritura del historial Git, force-push, `reset`, `rebase`.
- Operaciones sobre producción (migraciones remotas, borrados, despliegues) sin petición explícita.
- Migración total a TypeScript o cambio de framework.

## Verificaciones por fase
| Fase | Tester | Security Audit | Visual QA | Playwright |
|---|---|---|---|---|
| 1 | CI + migraciones desde cero | **Sí** | No | Solo smoke de preview |
| 2 | lint, tests, build | No | No | No |
| 3 | n/a (docs) | No | No | No |
| 4 | tests focalizados + caracterización | No | **Sí** por pantalla | Bajo petición |
| 5 | CI | No | No | No |
| 6 | pruebas SQL en staging | **Sí** | No | No |

## Antes de ejecutar
Al pedir "ejecuta el plan 20261213-architecture-staging-quality" se creará una ejecución nueva, se repetirán Analyst y Planner contra el worktree actual y se pedirá resolver D1–D4. Se recomienda ejecutar **solo la Fase 1** primero.
