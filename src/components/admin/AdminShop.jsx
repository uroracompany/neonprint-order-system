// Taller: the printers with who leads them (ADR 0010), the materials and the finishes.
// - tab: "production", "materials" or "terminations". onTab(tab).
import Segments from "../workbench/Segments";
import CatalogList from "./CatalogList";
import PrinterList from "./PrinterList";
import "./Admin.css";

const VIEWS = [{ value: "production", label: "Impresoras" }, { value: "materials", label: "Materiales" }, { value: "terminations", label: "Terminaciones" }];

export default function AdminShop({ userId, tab, onTab, onMessage }) {
  const choice = <Segments label="Qué ver" options={VIEWS} value={tab} onChange={(value) => onTab(value)} />;
  if (tab === "production") return <PrinterList userId={userId} choice={choice} onMessage={onMessage} />;
  const kind = tab === "materials" ? "material" : "termination";
  return <CatalogList key={kind} kind={kind} userId={userId} choice={choice} onMessage={onMessage} />;
}
