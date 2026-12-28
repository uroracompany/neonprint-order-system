// Frame of a screen built with the order board: its header, always in sight, and its content, with the same side margins.
// - header: props of BoardHeader.
// - notice: what cannot be missed, under the header. It stays in sight with it.
// - covered: another BoardPage is over this one, such as the page of an order over the list. It stays as it was, with its
//   filters and its place, but nobody can see it nor reach it. The parent of both is positioned.
import BoardHeader from "./BoardHeader";
import "./BoardPage.css";

export default function BoardPage({ header, covered = false, notice = null, children }) {
  return (
    <div className={`ob-page${covered ? " is-covered" : ""}`} inert={covered}>
      <div className="ob-page__top">
        <BoardHeader {...header} />
        {notice}
      </div>
      <main className="ob-page__main">{children}</main>
    </div>
  );
}
