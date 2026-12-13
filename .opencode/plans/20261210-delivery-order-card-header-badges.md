# Planner: Header y badges de las tarjetas de Entrega

## PLAN ID
`20261210-delivery-order-card-header-badges`

## Objetivo
Ordenar el header de las tarjetas de órdenes en Entrega y hacer que los badges de estado y pago usen el estándar compartido indicado por el usuario: mínimo 24 px de alto, fuente 11 px y padding 3 px 9 px. Cuando el ancho de una tarjeta sea estrecho, el grupo completo de avisos y badges va en una segunda fila debajo del identificador y la fecha, sin truncar sus textos.

## Decisiones / preguntas abiertas
- Tamaño confirmado por el usuario: `.pd-badge` base, `min-height: 24px`, `font-size: 11px`, `padding: 3px 9px`.
- Header estrecho confirmado por el usuario: los badges bajan juntos debajo de ID/fecha; conservar textos completos.
- No hay preguntas abiertas. No se requiere Playwright.

## Fuente e invariantes del área
- El flujo de Entrega conserva los estados y pagos canónicos establecidos en `src/utils/constants.js`; esta tarea no cambia estados, pagos, transiciones ni elegibilidad.
- La fuente visual actual está en `src/pages/page-delivery.jsx` (`renderOrderCard`) y `src/css-components/page-delivery.css`.
- El header presenta identificador y fecha en `.pd-order-card-identity`; el grupo `.pd-order-card-badges` contiene condicionalmente `NewOrderBadge`, el aviso de retorno, `StatusBadge` y `PaymentBadge`.
- El override `2209-2219` afecta tanto a badges de tarjeta como a la fila de estado del drawer. El nuevo tamaño de tarjeta debe quedar separado para preservar el tamaño actual del drawer.

## Archivos afectados
- `src/pages/page-delivery.jsx`: ajustar solo estructura/clases del header de `renderOrderCard` si el layout necesita un hook específico; mantener componentes, datos, etiquetas, condicionales y acciones actuales.
- `src/css-components/page-delivery.css`: ajustar reglas específicas de `.dlv-order-card-header`, `.dlv-order-card-identity`, `.dlv-order-card-badges` y badges de tarjeta; aislar las reglas del drawer.

No cambiar interfaces de funciones, contratos, datos, consultas ni componentes compartidos. No modificar otros módulos.

## Plan de implementación
1. Limitar el override de tamaño a los elementos de badges dentro de `.dlv-order-card-badges`; usar los valores confirmados (24 px mínimo, 11 px, 3 px 9 px). Conservar el selector y dimensiones actuales de `.dlv-order-drawer .pd-detail-status-row > .pd-badge` para no alterar el drawer. Revisar que los avisos de nueva asignación y retorno también sigan visibles con tamaño coherente donde corresponda.
2. Mantener la identidad como primera fila y el grupo de badges como unidad. Usar un contenedor CSS de la tarjeta (`.dlv-order-card`) y una regla de container query para que, al ancho estrecho de tarjeta, `.dlv-order-card-header` apile la identidad arriba y `.dlv-order-card-badges` abajo a ancho disponible. Fijar el umbral según el espacio necesario para identidad más los badges estándar, con prueba visual en tarjetas de 280–340 px; no depender solo de media query de viewport porque las tarjetas también son angostas en escritorio.
3. En la fila de badges permitir wrap interno y alineación inicial; reservar el ancho para los nombres completos (`white-space: nowrap` por badge), permitiendo que el grupo crezca en varias líneas si hay avisos adicionales. No recortar ni ocultar ID, fecha, avisos o nombres de badges.
4. En anchos donde quepan, mantener identidad y badges en la misma fila como en el patrón actual, evitando que el nuevo estilo cambie la composición amplia sin necesidad.
5. Evitar que reglas generales de Entrega hasta 820 px y las específicas hasta 760 px contradigan la distribución determinada por el ancho de tarjeta; revisar la cascada final y reducir o reubicar únicamente reglas que interfieran con este header.

## Casos límite y regresión
- Anchos reales de tarjeta 280, 320 y 340 px, en viewport de escritorio y móvil.
- Combinaciones de solo estado/pago y de ambos avisos más estado/pago; el grupo debe bajar unido y envolver internamente sin overflow.
- Etiquetas completas de estado, pago, fecha e identificador; fecha “Por definir”.
- Estado bloqueado por pago y estados/archive distintos deben conservar badges y acciones actuales, sin alterar elegibilidad.
- Interacción de tarjeta por mouse, Enter y Space permanece sin cambios.
- El status row del drawer conserva sus dimensiones previas.
- Badge base fuera de Entrega y otras pantallas no cambia.

## Aceptación
1. Badges de estado y pago en tarjetas de Entrega: mínimo 24 px, 11 px y padding 3 px 9 px.
2. En tarjeta estrecha, identidad/fecha ocupa la primera fila y el grupo completo de badges aparece debajo, con textos completos y sin desbordamiento horizontal.
3. Si hay ancho suficiente, identidad y grupo conservan distribución horizontal.
4. Avisos de asignación nueva y retorno siguen apareciendo junto al grupo y pueden envolver sin ocultarse.
5. El drawer, datos, etiquetas, acciones, filtros, consultas, permisos y reglas de negocio conservan su comportamiento.

## Verificación requerida al ejecutar
- Prueba focalizada existente de responsive/campos de tarjetas: `npm run test -- src/__tests__/delivery-sales-responsive-ui.test.js`; comprobar además `src/__tests__/delivery-card-production-parity.test.jsx` si sigue siendo relevante para el contrato de tarjeta. Ajustar/agregar pruebas solo si la implementación necesita una regresión automatizada específica y dentro del alcance aprobado.
- `npm run lint`, `npm run security:check` y `npm run build` según el flujo del proyecto.
- Visual QA requerido: escritorio con tarjeta estrecha, móvil, ancho suficiente, grupo simple y ambos avisos; revisar layout, overflow, foco/teclado y que el drawer no cambie.
- Security Audit no requerido: cambio exclusivamente visual, sin tocar datos, API, permisos, pagos ni Storage.
- Playwright no requerido (no solicitado).

## Riesgos y límites
- Los archivos de Entrega ya contienen cambios locales previos extensos. En ejecución, el Coder debe conservarlos y limitar su diff a este cambio.
- La cascada y los anchos computados todavía no se verificaron en navegador; el umbral final de container query se valida durante Visual QA.
- No se identifican dependencias de API, migración, esquema o modelo de datos.

## Original request
“Mira el estilo de la carta hazme una mejora objsera com part de la estrucutra del header de la carta se rompe otra cosa quiro que eso badge sean del tamaño estand[$plan:plan] ar de los badguen entinedes vamos”.

Decisiones posteriores confirmadas por el usuario: estándar 24 px mínimo, fuente 11 px, padding 3 px 9 px; en tarjetas estrechas, badges en segunda fila debajo de identificador/fecha con textos completos.

**Baseline commit:** `b3e82ee094fe03dc4ff6a88b3e7d498796d36027`

**Scope:** presentación del header de tarjeta de Entrega en los dos archivos indicados.

**Exclusiones:** cambios de negocio, datos/consultas/API, permisos, labels, comportamiento, acciones, otros módulos y cambios al tamaño del drawer.

## Aceptación de planificación

- El usuario aceptó el plan completo el 2026-12-10.
- La aceptación cierra la planificación; la ejecución requiere una solicitud explícita posterior según el flujo del proyecto.

**STATUS: DRAFT**
