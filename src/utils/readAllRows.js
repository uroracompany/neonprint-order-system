// The server answers at most this many rows at a time and does not say that there are more.
export const ROWS_AT_A_TIME = 1000;

/**
 * Every row of a query, in as many readings as it takes. `getQuery()` builds it again for each one, always in the same order.
 * Answers { data, error, count } like the query: without all of them, the error of the reading that failed.
 */
export async function readAllRows(getQuery) {
  const { data: first, error, count } = await getQuery();
  if (error || first?.length !== ROWS_AT_A_TIME) return { data: first, error, count };
  const rows = new Map(first.map((row) => [row.id, row]));
  for (let last = first; last.length === ROWS_AT_A_TIME;) {
    const from = rows.size;
    const next = await getQuery().range(from, from + ROWS_AT_A_TIME - 1);
    if (next.error || !next.data) return { data: null, error: next.error, count };
    last = next.data;
    // One that arrived meanwhile pushes the others, and the last one comes twice.
    last.forEach((row) => rows.set(row.id, row));
    if (rows.size === from) break;
  }
  return { data: [...rows.values()], error: null, count };
}
