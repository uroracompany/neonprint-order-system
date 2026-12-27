import { describe, expect, it, vi } from "vitest";
import { ROWS_AT_A_TIME, readAllRows } from "../utils/readAllRows";

const makeRows = (from, length) => Array.from({ length }, (_, index) => ({ id: from + index }));
// A query that answers the first rows, or the ones that are asked for with range().
const makeTable = (rows) => {
  const range = vi.fn(async (from, to) => ({ data: rows.slice(from, to + 1), error: null }));
  return { range, getQuery: () => Object.assign(Promise.resolve({ data: rows.slice(0, ROWS_AT_A_TIME), error: null, count: rows.length }), { range }) };
};

describe("reading every row", () => {
  it("asks once when the server had room for all of them", async () => {
    const { getQuery, range } = makeTable(makeRows(0, 999));
    expect((await readAllRows(getQuery)).data).toHaveLength(999);
    expect(range).not.toHaveBeenCalled();
  });

  it("goes on until there are no more, so that none is left out without anybody knowing", async () => {
    const { getQuery, range } = makeTable(makeRows(0, 2300));
    const { data, count } = await readAllRows(getQuery);
    expect([data.length, data.at(-1).id, count]).toEqual([2300, 2299, 2300]);
    expect(range.mock.calls).toEqual([[1000, 1999], [2000, 2999]]);
  });

  it("does not repeat the ones that another person pushed while it was reading", async () => {
    const range = vi.fn(async () => ({ data: makeRows(999, 5), error: null }));
    const { data } = await readAllRows(() => Object.assign(Promise.resolve({ data: makeRows(0, 1000), error: null }), { range }));
    expect(data.map(({ id }) => id)).toEqual(makeRows(0, 1004).map(({ id }) => id));
  });

  it("does not show half a list as if it were all of it", async () => {
    const range = async () => ({ data: null, error: { message: "sin red" } });
    expect(await readAllRows(() => Object.assign(Promise.resolve({ data: makeRows(0, 1000), error: null }), { range }))).toMatchObject({ data: null, error: { message: "sin red" } });
  });
});
