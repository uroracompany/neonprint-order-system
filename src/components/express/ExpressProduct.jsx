// One product of an express invoice: what it is, who makes it and its price. Closed, it is one line that opens it again.
// - people: getExpressPeople. problem: what it still needs. - onChange(patch). onOpen(), onRemove(): only when there are two.
import { PRODUCTION_AREAS, getPrintTypes } from "../../utils/constants";
import { MAX_LINE_TEXT, getLineAmount } from "../../utils/invoiceRules";
import { formatMoney } from "../../utils/money";
import { describeWorkPlace } from "../../utils/productionWork";
import ChoiceField from "../workbench/ChoiceField";
import TextField from "../workbench/TextField";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import "./express.css";

const AREAS = PRODUCTION_AREAS.map(({ code, label }) => ({ value: code, label }));

export default function ExpressProduct({ product, number, isOpen, people, problem, disabled = false, onChange, onOpen, onRemove }) {
  const amount = getLineAmount(product);
  const price = amount ? formatMoney(amount) : "—";
  if (!isOpen) {
    const place = product.area && describeWorkPlace({ production_area_code: product.area, print_type: product.type });
    return (
      <button type="button" className="ex-closed" disabled={disabled} aria-label={`Editar el producto ${number}`} onClick={onOpen}>
        <span><b>{product.description.trim() || `Producto ${number}`}</b><small className={problem ? "is-missing" : undefined}>{problem || place}</small></span>
        <strong>{price}</strong>
        <BoardIcon name="edit" size={16} />
      </button>
    );
  }
  const types = getPrintTypes(product.area);
  return (
    <div className="ex-product" role="group" aria-label={`Producto${number ? ` ${number}` : ""}`}>
      <div className="ex-product__name">
        <TextField label={number ? `Producto ${number}` : "Producto"} placeholder="Ej. Logo para una camiseta" maxLength={MAX_LINE_TEXT} value={product.description} disabled={disabled} onChange={(description) => onChange({ description })} />
        {onRemove && <button type="button" className="iv-line__remove" aria-label={`Quitar el producto ${number}`} disabled={disabled} onClick={onRemove}><BoardIcon name="close" size={16} /></button>}
      </div>
      <ChoiceField label="Departamento" value={product.area} options={AREAS} disabled={disabled} onChange={(area) => onChange({ area, type: "", personId: "" })} />
      {types.length > 0 && <ChoiceField label="Tipo" value={product.type} options={types.map(({ code, shortLabel }) => ({ value: code, label: shortLabel, icon: code }))} disabled={disabled} onChange={(type) => onChange({ type })} />}
      {people.length > 0 && <ChoiceField label="Quién lo hace" value={product.personId} options={people.map(({ id, name, email }) => ({ value: id, label: name || email }))} disabled={disabled} onChange={(personId) => onChange({ personId })} />}
      <div className="ex-numbers">
        <TextField label="Cantidad" inputMode="decimal" value={product.quantity} disabled={disabled} onChange={(quantity) => onChange({ quantity })} />
        <TextField label="Precio" inputMode="decimal" placeholder="0" value={product.price} disabled={disabled} onChange={(value) => onChange({ price: value })} />
        <p><small>Importe</small><b>{price}</b></p>
      </div>
    </div>
  );
}
