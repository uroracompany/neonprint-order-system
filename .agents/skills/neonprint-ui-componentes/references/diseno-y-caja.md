# Referencia visual de NeonPrint: Diseño y Caja

**Referencia para nuevos componentes de NeonPrint.** Usa Diseño para el ritmo visual de la bandeja y las tarjetas; usa Caja para formularios, montos, estados de pago y confirmaciones. Comparte la estructura, no las reglas del negocio. Este esquema no exige rediseñar las pantallas ya construidas.

# Qué referencia usar

| Si el componente es… | Toma como referencia | Verifica en el proyecto |
|---|---|---|
| Encabezado, métricas o bandeja de órdenes | Diseño: logo, jerarquía, separación entre bloques y cuadrícula. | `src/pages/page-designer.jsx` y `src/css-components/page-designer.css`. |
| Control de búsqueda, filtro o paginación | Primitivas que ya reutilizan Diseño y Caja. | `ClientCombobox.jsx`, `FilterSelect.jsx`, `DesignerOrderTypeFilter.jsx` y `Pagination.jsx`. |
| Tarjeta operativa | Diseño para estructura; Caja para la variante de información financiera. | Ambas vistas usan clases `ps-order-card`; los estilos locales no deben cambiar los demás consumidores. |
| Pago, crédito, saldo o confirmación | Caja: orden de información, resumen, validación y error. | `src/pages/page-quote.jsx`, `src/css-components/page-quote.css`, `PaymentFormModal.jsx` y `SettleCreditModal.jsx`. |
| Estado visual | Badges existentes, no colores improvisados. | `src/components/ui/Badge.jsx`: `StatusBadge` para la orden y `PaymentBadge` para el pago. |

Si las dos pantallas difieren, conserva primero el componente compartido y el comportamiento de la vista que recibe el cambio. Usa Diseño o Caja solo para la parte indicada. Documenta excepciones locales; no copies todo un archivo CSS de otro módulo.

# Base visual: valores compartidos que ya existen

| Uso | Valor de referencia | Regla |
|---|---|---|
| Fondo de página / superficie / superficie secundaria | `#F0F2F7` / `#FFFFFF` / `#F5F7FB` | El fondo separa bloques; la superficie marca componentes con contenido. |
| Texto principal / secundario | `#0F1E40` / `#4A5E80` | No uses `#8899B5` para etiquetas imprescindibles: sobre blanco da aproximadamente 2,89:1. |
| Borde / borde fuerte | `#DDE3EF` / `#B8C3DA` | Un borde por separación. Al foco, usa el indicador del control, no un cambio sutil de fondo. |
| Acción principal | `#091127` | Prioriza una acción dominante por bloque, no por cada control. |
| Radios base | `8 / 12 / 16 / 20 px` | Reutiliza el radio del patrón existente; Caja también declara `14 px` en su variante de tarjeta o panel. |
| Sombra suave | `0 1px 4px rgba(15,30,64,.06)` | Usa sombra discreta en superficies elevadas; no eleves cada contenedor. |

**Métrica nueva de bandeja:** toma como base `.pd-metric-card`: mínimo declarado de `112 px`, relleno `16 × 20 px`, icono de `48 × 48 px` y separación de `14 px` en `.pd-metrics` (Diseño, CSS líneas 699–751). Son medidas declaradas antes de adaptaciones; no fijes una altura rígida. No conviertas las métricas especiales de Caja/Créditos al tamaño de Diseño por defecto. Mantén la familia tipográfica del módulo (Diseño declara Poppins) y reutiliza sus clases de etiqueta, valor y texto secundario.

Valores declarados en `page-designer.css` (`--pd-*`) y `page-quote.css` (`--pq-*`). Son una referencia para reutilizar, no un pedido de renombrar variables ni de crear una segunda paleta. Para espaciado, tipografía y anchos, copia el bloque equivalente y sus reglas de adaptación antes de introducir medidas nuevas.

# Esqueleto de una pantalla operativa

```mermaid
flowchart TB
  A[Encabezado del módulo] --> B[Métricas opcionales]
  B --> C[Panel de trabajo: título y filtros]
  C --> D[Resultados: tarjetas o tabla]
  D --> E[Paginación, si aplica]
  D -. Ver orden .-> F[Detalle o diálogo]
```

1. **Encabezado:** marca, título claro y acciones de alcance general; no duplicar enlaces o acciones de fila. Las métricas van debajo y son opcionales.

2. **Panel de trabajo:** título y filtros comparten contenedor. Una lista de tarjetas que deba quedar fuera va debajo, en un contenedor transparente; eso no quita la superficie de cada tarjeta. Si la vista es tabla, su pie pertenece a la tabla.

3. **Resultados:** usa tarjetas para reconocer y accionar una orden; usa tabla para comparar columnas homogéneas. No ofrezcas ambas vistas si no resuelven una necesidad distinta.

4. **Detalle:** conserva filtros, página y posición al cerrar. Usa diálogo para confirmar o editar una tarea breve; usa una vista de detalle cuando el trabajo requiera varias secciones, archivos o navegación propia.

# Contratos por componente

| Componente | Patrón a conservar | Qué puede variar |
|---|---|---|
| Métrica | Icono, valor protagonista y etiqueta. Misma altura visual y espaciado entre métricas hermanas. | Cifra, etiqueta, icono y color semántico; no cambiar tamaños por módulo sin motivo documentado. |
| Filtros | Búsqueda visible; selectores con etiqueta, opción vacía y control para limpiar cuando aplique. Reiniciar página al cambiar filtros. | Campos y opciones propios de la vista. No cambiar el significado de filtros existentes. |
| Tarjeta de orden | Encabezado identificable; datos escaneables en pares etiqueta/valor; fila de acciones estable. «Ver orden» a la izquierda y acciones operativas a la derecha para la variante de tarjetas de órdenes. | Qué campos aparecen y qué acciones permite el rol. Sin avatar ni fecha por defecto: incluirlos si afectan la decisión (p. ej., vencimiento). |
| Badges | Cada badge expresa una sola categoría con texto. Mostrar «Sin clasificar» como badge neutro. Para el tipo de orden, icono + etiqueta «Tipo» y debajo el badge con el valor. | Estado de orden, pago, tipo o prioridad según su variante; no confundir un estado de pago con uno de producción. |
| Tabla y paginación | Alinear montos a la derecha, mantener encabezados y acciones reconocibles. Un solo borde superior, a todo el ancho del pie; quitar el divisor corto redundante sobre los controles si existe. | Columnas, orden, cantidad por página y acciones autorizadas. |
| Diálogo y campos | Título concreto, campo con etiqueta, error junto al campo y una acción primaria. Inputs de texto con cursor de edición; no usar `cursor: pointer`. | Campos, validaciones y permisos. Si una acción está deshabilitada, distinguir inválido, sin permiso o guardando; ayudar al usuario a entender el motivo. |

## Ejemplo de tarjeta

```text
ORD-0246 · Cliente ejemplo                     [Estado]
Tipo                     Vendedor               Archivos
[Normal]                 Ana                    3

[Ver orden]                     [Acción disponible] [···]
```

Datos ficticios. En la tarjeta actual de Diseño aparecen vendedor, tipo, archivos y fecha de entrega. Caja puede priorizar monto, saldo y estado de pago; no los copies a todos los módulos. Entrega conserva sus propios datos y acciones aunque siga la misma estructura visual.

# Estados, tamaños y accesibilidad

- **Carga:** conserva la estructura con un esqueleto o indicador local. **Vacío:** distingue módulo sin datos de filtros sin coincidencias. **Error:** explica qué falló y ofrece reintentar si procede. **Guardando:** bloquea el doble envío. **Sin permiso:** conserva las reglas del módulo; ocultar un botón no sustituye el control de acceso.

- **Pantalla estrecha:** apila o reagrupa filtros y acciones sin ocultar la principal. Una tarjeta puede crecer con texto largo o aumento de fuente; evita recortar importes, nombres de acción o estados. Para tablas anchas, limita el desplazamiento horizontal al contenedor de la tabla.

- **Teclado:** tabulación lógica, foco visible y nombres accesibles en controles de solo icono. En diálogo, foco inicial útil, Escape cuando proceda y devolución de foco al disparador. No dependas solo del color ni del hover para comunicar significado. Respeta la reducción de movimiento.

# Regla para crear un componente

1. **Nombrar el patrón:** métrica, filtro, tabla, badge, tarjeta o diálogo. Buscar un componente del inventario antes de escribir otro.

2. **Elegir el dueño del estilo:** si solo cambia una vista, encapsular el CSS bajo el módulo. Si cambia una primitiva compartida, identificar sus consumidores y comprobar al menos otra vista que la use.

3. **Ensamblar en lugar de duplicar:** reusar directamente si el contrato coincide; añadir una variante semántica si coinciden la estructura y el comportamiento; crear uno local si el flujo o sus permisos son distintos. No extraer un componente genérico solo porque dos capturas se parecen.

4. **Validar solo el alcance:** componente nuevo, su vista receptora y un segundo consumidor si hubo cambio compartido. Si se hacen capturas, comparar al mismo ancho; si solo se revisaron imágenes, marcar la interacción como no verificada.

## Ficha para pegar en Codex

```text
Pantalla y rol:
Resultado esperado:
Patrón y componente existente que se reutiliza:
Referencia visual (Diseño o Caja) y parte exacta que se toma:
Datos, estados y acciones que se conservan:
Variantes: normal / carga / vacío / error / deshabilitado:
Comportamiento a ancho normal y estrecho:
Archivos propios y consumidores compartidos a revisar:
Cómo se valida; qué queda sin verificar:
```

**Criterio de cierre:** el nuevo componente usa primitivas y estilos del proyecto, no cambia reglas del negocio y no desacomoda otra pantalla. No se requiere volver a auditar la interfaz completa.

# Ubicaciones de referencia

- **Diseño:** `src/pages/page-designer.jsx:2437–2528` para métricas y bandeja; `:2680–2802` para tarjeta, tipo, acciones y paginación.

- **Caja:** `src/pages/page-quote.jsx:554–612` para detalle y resumen; `:2974–3069` para bandeja, filtros, tabla, carga y vacío. Busca el pie paginado de facturas alrededor de `:956` y su borde en `src/css-components/page-admin.css:4526–4541`.

Las rutas y valores son referencias; si la implementación actual difiere, verifica cuál regla se aplica a la variante y conserva el contrato del módulo.
