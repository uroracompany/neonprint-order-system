// The lines of an invoice while it is written. Enter goes to the next line, and makes one after the last.
import { useEffect, useRef } from "react";
import { MAX_LINE_TEXT, getLineAmount, newInvoiceLine } from "../../utils/invoiceRules";
import { formatMoney, parseMoney } from "../../utils/money";
import BoardIcon from "../workbench/orderboard/BoardIcon";

const MAX_LINES = 50;
const isWrong = (text) => parseMoney(text) === null;

export default function InvoiceLines({ lines, disabled = false, onChange }) {
  const listRef = useRef(null);
  const focusLineRef = useRef(null);
  // The line that was just made is the one to write.
  useEffect(() => {
    if (!focusLineRef.current) return;
    listRef.current.querySelector(`[data-line="${focusLineRef.current}"] input`)?.focus();
    focusLineRef.current = null;
  }, [lines]);

  const change = (key, patch) => onChange(lines.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  const add = () => {
    if (lines.length >= MAX_LINES) return;
    const line = newInvoiceLine();
    focusLineRef.current = line.key;
    onChange([...lines, line]);
  };
  const remove = (key) => {
    const left = lines.filter((line) => line.key !== key);
    onChange(left.length ? left : [newInvoiceLine()]);
  };
  const onKeyDown = (event, index) => {
    if (event.key !== "Enter" || event.target.tagName !== "INPUT") return;
    event.preventDefault();
    const next = lines[index + 1];
    if (next) listRef.current.querySelector(`[data-line="${next.key}"] input`)?.focus();
    else add();
  };

  return (
    <>
      <div className="iv-lines" role="table" aria-label="Productos y servicios" ref={listRef}>
        <div className="iv-line iv-line--head" role="row">
          {["Descripción", "Cantidad", "Precio", "Importe"].map((title) => <span key={title} role="columnheader">{title}</span>)}
          <span role="columnheader"><span className="ob-sr-only">Quitar</span></span>
        </div>
        {lines.map((line, index) => {
          const place = `línea ${index + 1}`;
          const amount = getLineAmount(line);
          return (
            <div key={line.key} className="iv-line" role="row" data-line={line.key} onKeyDown={(event) => onKeyDown(event, index)}>
              <span role="cell"><input className="bw-input" aria-label={`Descripción, ${place}`} placeholder="Ej. Letrero de 2 x 1 m" maxLength={MAX_LINE_TEXT} value={line.description} disabled={disabled} onChange={(event) => change(line.key, { description: event.target.value })} /></span>
              <span role="cell"><input className="bw-input" aria-label={`Cantidad, ${place}`} inputMode="decimal" autoComplete="off" value={line.quantity} aria-invalid={isWrong(line.quantity) || undefined} disabled={disabled} onChange={(event) => change(line.key, { quantity: event.target.value })} /></span>
              <span role="cell"><input className="bw-input" aria-label={`Precio, ${place}`} inputMode="decimal" autoComplete="off" placeholder="0" value={line.price} aria-invalid={isWrong(line.price) || undefined} disabled={disabled} onChange={(event) => change(line.key, { price: event.target.value })} /></span>
              <b role="cell">{amount === null ? "—" : formatMoney(amount)}</b>
              <span role="cell"><button type="button" className="iv-line__remove" aria-label={`Quitar la ${place}`} disabled={disabled} onClick={() => remove(line.key)}><BoardIcon name="close" size={16} /></button></span>
            </div>
          );
        })}
      </div>
      <button type="button" className="op-button op-foot is-soft" disabled={disabled || lines.length >= MAX_LINES} onClick={add}><BoardIcon name="plus" size={16} />Agregar línea</button>
    </>
  );
}
