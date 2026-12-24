// Frame of a screen built with the order board: its header and its content, with the same side margins.
// `header`: props of BoardHeader.
import BoardHeader from "./BoardHeader";
import "./BoardPage.css";

export default function BoardPage({ header, children }) {
  return (
    <div className="ob-page">
      <BoardHeader {...header} />
      <main className="ob-page__main">{children}</main>
    </div>
  );
}
