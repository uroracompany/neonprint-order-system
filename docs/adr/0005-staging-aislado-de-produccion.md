# ADR-0005: Staging en un proyecto Supabase separado

**Estado:** Vigente

## Contexto
El desarrollo local y los despliegues Preview apuntaban al mismo proyecto Supabase
que producción. Una prueba podía escribir datos reales. No había forma de validar
cambios de datos antes de llegar a producción.

## Decisión
- Existe un proyecto Supabase de staging, independiente (`docs/staging-setup.md`).
  Se crea desde `supabase/baseline/` y se siembra con usuarios de prueba.
- El desarrollo local se ejecuta con `--mode staging` y `.env.staging.local`
  (ignorado por git).
- `scripts/dev-environment-guard.mjs` avisa si el entorno local apunta a producción
  y, con `NEONPRINT_DEV_STRICT=1`, lo bloquea.
- `scripts/validate-supabase-client-env.mjs` hace lo mismo para builds Preview; con
  `ENFORCE_PREVIEW_ISOLATION=1` el build falla si apunta a producción.
- Los scripts de staging rechazan cualquier destino que sea el proyecto de producción.
- La `service_role` de staging vive solo en archivos locales ignorados; no se
  versiona ni se usa en código de navegador.

## Consecuencias
- (+) Se puede probar un flujo completo sin riesgo para datos reales.
- (+) El mismo repositorio sirve a ambos entornos; solo cambian variables.
- (−) Hay que mantener el baseline al día cuando cambia el esquema de producción.
  Antes de cada release con cambios de base de datos, aplicar las migraciones en
  staging primero.
- (−) Quedan pasos manuales fuera del repositorio: edge functions, secretos, `pg_cron`
  y variables de Vercel Preview.

## Alternativas descartadas
- Supabase Branching: parte de las migraciones del repositorio, que no incluyen las
  tablas base (`list_branches` de producción devolvía vacío).
- Una base de datos local con Docker: no estaba disponible en la máquina de trabajo,
  y el flujo se probó contra un proyecto real.
