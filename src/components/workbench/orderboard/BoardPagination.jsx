// "Mostrando 1 a 10 de 38 órdenes" (or whatever `items` are) and the page buttons; nothing when everything fits in one page.
import BoardIcon from "./BoardIcon";
import "./OrderBoard.css";

const getPages = (page, totalPages) => {
  const pages = [];
  for (let number = 1; number <= totalPages; number += 1) {
    if (totalPages <= 7 || number === 1 || number === totalPages || Math.abs(number - page) <= 1) pages.push(number);
    else if (pages.at(-1) !== null) pages.push(null);
  }
  return pages;
};

export default function BoardPagination({ page, totalPages, from, to, total, items = "órdenes", onPageChange }) {
  if (totalPages <= 1) return null;
  return (
    <nav className="ob-pagination" aria-label={`Páginas de ${items}`}>
      <p>Mostrando {from} a {to} de {total} {items}</p>
      <div>
        <button type="button" disabled={page === 1} onClick={() => onPageChange(page - 1)} aria-label="Página anterior">
          <BoardIcon name="previous" size={16} strokeWidth={2.6} /><span className="ob-pagination__text">Anterior</span>
        </button>
        {getPages(page, totalPages).map((number, index) => (number === null
          ? <span key={`gap-${index}`} className="ob-pagination__gap" aria-hidden="true">…</span>
          : (
            <button key={number} type="button" className="ob-pagination__number" aria-label={`Página ${number}`} aria-current={number === page ? "page" : undefined} onClick={() => onPageChange(number)}>
              {number}
            </button>
          )))}
        <strong className="ob-pagination__short">{page} de {totalPages}</strong>
        <button type="button" disabled={page === totalPages} onClick={() => onPageChange(page + 1)} aria-label="Página siguiente">
          <span className="ob-pagination__text">Siguiente</span><BoardIcon name="next" size={16} strokeWidth={2.6} />
        </button>
      </div>
    </nav>
  );
}
