// The changes that useOrdersRealtimeSync brings: [{ id, operation }], one without an id when anything may have changed.

/** Whether these changes can be of more than some orders. None at all: a first reading, or one that somebody asked for. */
export const mayBeAnything = (changes) => !changes?.length || changes.some(({ id }) => !id);
