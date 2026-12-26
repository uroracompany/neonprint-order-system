// Taller: its departments (ADR 0010), the materials and the finishes.
// - tab: "production", "materials" or "terminations". onTab(tab).
import Segments from "../workbench/Segments";
import AreaList from "./AreaList";
import CatalogList from "./CatalogList";
import "./Admin.css";

const VIEWS = [{ value: "production", label: "Departamentos" }, { value: "materials", label: "Materiales" }, { value: "terminations", label: "Terminaciones" }];

export default function AdminShop({ userId, tab, onTab, onMessage }) {
  const choice = <Segments label="Qué ver" options={VIEWS} value={tab} onChange={(value) => onTab(value)} />;
  if (tab === "production") return <AreaList userId={userId} choice={choice} onMessage={onMessage} />;
  const kind = tab === "materials" ? "material" : "termination";
  return <CatalogList key={kind} kind={kind} userId={userId} choice={choice} onMessage={onMessage} />;
}
