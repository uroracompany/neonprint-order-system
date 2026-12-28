# ADR-0004: CSS por página junto con Tailwind

**Estado:** Vigente, con deuda reconocida

## Contexto
Cada rol tiene una pantalla con identidad visual propia. El proyecto usa Tailwind 4
(`src/index.css`) y hojas de estilo por página en `src/css-components/`
(`page-designer.css`, `page-seller.css`, `page-production.css`).

## Decisión
- Las pantallas siguen con su CSS propio con prefijo de clase por pantalla
  (`designer-…`, `delivery-…`); Tailwind se usa para utilidades.
- No se reescribe el CSS existente de golpe. Cualquier cambio visual se verifica en
  el entorno real, no solo en pruebas.

## Consecuencias
- (+) Cada pantalla evoluciona sin afectar a las demás en lo visual.
- (−) Llegó a haber hojas de más de 10 000 líneas con cascada global: los PR #21–#23 corrigieron diferencias entre desarrollo y
  producción que venían de ese orden de carga.
- (−) Un error de layout puede ser sutil (p. ej. el pie del drawer del diseñador con
  `flex: 1 1 220px` en columna).

## Reglas mientras dure la deuda
1. Prefijar todo selector nuevo con el de su pantalla o componente.
2. No introducir reglas globales dentro de una hoja de página.
3. Para componentes compartidos nuevos, preferir una hoja junto al componente
   (como `BoardHeader.css`) en lugar de ampliar la hoja de la página.
4. En la Fase 4, mover estilos junto a cada feature al modularizar.

## Alternativas consideradas
- CSS Modules o solo Tailwind: viable, pero exige reescritura; se evalúa dentro de la
  modularización, no antes.

## Estado (2026-12-27)
Las pantallas rehechas llevan su hoja junto a cada componente. De las hojas de página
quedan tres, pequeñas, con la base común; nada nuevo se escribe en ellas.
