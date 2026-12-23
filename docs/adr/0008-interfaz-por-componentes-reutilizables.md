# ADR 0008 — Interfaz por componentes reutilizables

## Contexto

Ventas y Diseño ya comparten la barra superior, los filtros, la tarjeta de orden, las métricas y los esqueletos de carga (`src/components/workbench/`). Caja, Producción y Entrega copiaron ese marcado dentro de sus páginas: `page-quote.jsx` llegó a más de 3.500 líneas con 14 componentes declarados dentro, y el CSS de Caja repite valores de Diseño. Cada copia diverge con el tiempo (por ejemplo, los contadores de los filtros de Créditos con otro fondo que los de Caja) y obliga a corregir lo mismo en varios lugares.

## Decisión

La interfaz se arma con componentes reutilizables que se adaptan a cada apartado mediante propiedades y espacios (*slots*), no mediante copias:

1. **Una página solo compone.** Los archivos de `src/pages/` no declaran componentes propios, solo el de la página. Las partes de un apartado viven en `src/components/<apartado>/`.
2. **Lo que se repite entre apartados es un componente compartido** en `src/components/workbench/` (bandeja de trabajo: barra superior, métricas, filtros, pestañas, botón de vista, tarjetas, esqueletos) o `src/components/ui/` (modal, insignias, paginación).
3. **La adaptación por apartado se hace con propiedades:** textos, acciones, contenido de los espacios y, mientras convivan estilos de páginas distintas, el prefijo de clases del apartado (`pd`, `pq`…). Las clases existentes se conservan para no alterar lo que ya se ve.
4. **Cada componente compartido declara su CSS** junto a él o en la hoja que ya lo estiliza; las páginas no vuelven a copiar sus valores (ADR 0004 sigue rigiendo los prefijos).
5. **Las pruebas apuntan al componente** (renderizado o archivo del componente), no al texto de la página.

La migración es gradual y sin cambios visibles, por etapas (plan `20261221-caja-reusable-components`): Caja primero; luego Producción, Entrega y Admin.

## Consecuencias

Un ajuste de diseño compartido se hace una vez y alcanza a todos los apartados; por eso todo cambio en `components/workbench/` o `components/ui/` se verifica en cada apartado que lo usa. Las páginas se reducen a estado y composición. Las pruebas que leían el texto de una página se actualizan al moverse el código.

## Alternativas

Seguir copiando el marcado por página es más rápido a corto plazo, pero multiplica las correcciones y las diferencias visuales. Reescribir todo con una librería de componentes externa cambiaría el aspecto y es un riesgo mayor; se eligió extraer y reutilizar lo que ya existe.
