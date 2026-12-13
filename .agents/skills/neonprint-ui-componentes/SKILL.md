---
name: neonprint-ui-componentes
description: Usa la guía de Diseño y Caja de NeonPrint antes de crear, adaptar o revisar visualmente un componente React, CSS o una pantalla operativa. Aplica a tarjetas, métricas, tablas, paginación, filtros, badges, formularios y diálogos. No aplica a tareas solo de API, datos o lógica sin impacto visual.
---

# Componentes de NeonPrint

Usa este skill antes del primer cambio visual. Lee la sección pertinente de [la guía local](references/diseno-y-caja.md). Sigue el flujo y los permisos de `AGENTS.md`; este skill no autoriza cambios fuera del encargo ni agrega una auditoría general.

1. **Define el alcance.** Identifica pantalla, rol, patrón visual y estados del componente. Protege los datos, permisos, transiciones y acciones ya existentes en el módulo.
2. **Busca primero lo que ya existe.** Empieza en la vista receptora y en `src/components/ui/`, `src/components/orders/` y `src/css-components/`, solo donde corresponda. Reutiliza si el contrato coincide; añade una variante si solo cambia la presentación; mantén un componente local si el flujo o los permisos son distintos. No copies una página ni importes su CSS completo solo por estética.
3. **Elige la referencia por propósito.** Usa **Diseño** para encabezado, métricas de bandeja, estructura de tarjetas y jerarquía visual. Usa **Caja** para formularios, importes, estados de pago y confirmaciones. Copia el patrón visual, no campos ni reglas de otro módulo. Si ya existe una primitiva compartida, úsala.
4. **Aplica las reglas del patrón.** Distingue panel de filtros, contenedor de resultados y superficie de cada tarjeta. Para tarjetas de órdenes, coloca «Ver orden» a la izquierda y acciones operativas a la derecha cuando aplique. Usa badges de texto con significado; «Sin clasificar» es neutro. En tablas con paginación, deja un solo borde superior de ancho completo en el pie. Mantén los campos de texto con cursor de edición y usa las variantes de carga, vacío, error, guardado o deshabilitado que correspondan.
5. **Valida solo lo afectado.** Comprueba el componente en su vista receptora, a ancho normal y estrecho y con teclado, según el entorno permitido. Si cambias CSS o una primitiva compartida, identifica consumidores y comprueba al menos uno adicional. Usa el mismo ancho al comparar capturas; si solo hay capturas, no declares verificados filtros, acciones ni reglas. No arranques navegador ni ejecutes pruebas visuales fuera del flujo del repositorio.

Entrega una nota breve: **referencia aplicada · componente reutilizado o motivo para crear uno · comportamiento preservado · validación realizada y pendiente**. No vuelvas a auditar lo ya construido para una tarea aislada.
