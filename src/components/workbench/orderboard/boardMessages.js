// The message of a list that could not load or has nothing to show, the same in every section. The section only says
// what is its own: `settled`, a category that is empty because nothing is pending in it, and `empty`, the first time.
export function getBoardMessage({ error, search, filtered = false, settled = null, empty, onRetry, onCreate, onClear, onClearSearch }) {
  const clear = { label: "Quitar filtros", onClick: onClear };
  if (error) {
    return {
      icon: "offline", tone: "returned", title: "No pudimos cargar tus órdenes",
      text: "Revisa tu conexión a internet y vuelve a intentarlo. Tus órdenes están guardadas.",
      actions: [{ label: "Reintentar", onClick: onRetry }],
    };
  }
  if (search) {
    return {
      icon: "noResults", tone: "quote", title: `No encontramos «${search}»`,
      text: filtered
        ? "Puede que los filtros la estén ocultando. Quítalos o prueba con otro nombre."
        : "Prueba con otro nombre, con el teléfono o con el número de orden.",
      actions: [
        filtered ? clear : { label: "Borrar búsqueda", onClick: onClearSearch },
        ...(onCreate ? [{ label: "Crear orden", onClick: onCreate }] : []),
      ],
    };
  }
  if (settled) return { icon: "check", tone: "delivery", ...settled, actions: [{ label: "Ver todas las órdenes", onClick: onClear }] };
  if (filtered) {
    return { icon: "noResults", tone: "quote", title: "Ninguna orden cumple estos filtros", text: "Quita uno arriba o empieza de nuevo.", actions: [clear] };
  }
  return { icon: "box", tone: "quote", actions: onCreate ? [{ label: "Crear la primera orden", onClick: onCreate }] : [], ...empty };
}
