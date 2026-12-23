import { useState } from "react";

// Pages of a list that is already in memory. `resetKey` is what the list depends on: when it changes, back to page one.
export default function usePagedRows(rows, resetKey, pageSize = 10) {
  const [current, setCurrent] = useState({ key: resetKey, page: 1 });
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = current.key === resetKey ? Math.min(current.page, totalPages) : 1;
  return {
    rows: rows.slice((page - 1) * pageSize, page * pageSize),
    pagination: { currentPage: page, totalPages, onPageChange: (nextPage) => setCurrent({ key: resetKey, page: nextPage }) },
  };
}
