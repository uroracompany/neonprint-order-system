// A value that is copied when it is pressed, such as a phone. It says so in the same place, without moving anything. `plain`:
// as part of the text around it, without colour.
import { useEffect, useRef, useState } from "react";
import { copyText } from "../../utils/copyText";
import BoardIcon from "./orderboard/BoardIcon";
import "./CopyBadge.css";

const MESSAGES = { copied: "Copiado", failed: "No se copió" };

export default function CopyBadge({ value, label, plain = false }) {
  const [result, setResult] = useState("");
  const timerRef = useRef(null);
  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const copy = async () => {
    const copied = await copyText(value);
    setResult(copied ? "copied" : "failed");
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setResult(""), 1800);
  };

  return (
    <button type="button" className={`cb${plain ? " cb--plain" : ""}`} data-result={result || undefined} title="Copiar" aria-label={`Copiar ${label} ${value}`} onClick={copy}>
      <span className="cb__text">
        <span className="cb__value">{value}</span>
        <span className="cb__message" role="status">{MESSAGES[result]}</span>
      </span>
      <BoardIcon name={result === "copied" ? "check" : "copy"} size={15} strokeWidth={2.4} />
    </button>
  );
}
