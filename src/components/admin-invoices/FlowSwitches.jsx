// How the orders reach Caja: with an invoice (ADR 0009) and through Control de facturación (ADR 0022). `list`: useInvoiceList.
import { useCallback, useEffect, useState } from "react";
import { isBillingControlOn, readLastControlChange, readLastFlowChange, setBillingControl, setInvoiceFlow } from "../../services/invoicesService";
import FlowSwitchCard from "./FlowSwitchCard";

const INVOICES = {
  title: "Trabajar con facturas",
  now: {
    true: "Diseño le hace una factura a cada orden, y Caja cobra esa factura.",
    false: "Las órdenes van a Caja sin factura.",
  },
  questions: {
    true: {
      title: "¿Trabajar con facturas?",
      hint: "Desde ahora, cada orden llega a Caja con su factura. Las que ya están en Caja terminan como hasta hoy. Puedes apagarlo cuando quieras.",
      confirmLabel: "Encender",
      busyLabel: "Encendiendo…",
    },
    false: {
      title: "¿Volver a trabajar sin facturas?",
      hint: "Las órdenes vuelven a llegar a Caja sin factura. Las facturas que ya están en Caja se terminan de cobrar allí. No se borra nada.",
      confirmLabel: "Apagar",
      busyLabel: "Apagando…",
    },
  },
  done: { true: "Desde ahora se trabaja con facturas.", false: "Las órdenes vuelven a ir a Caja sin factura." },
};
const CONTROL = {
  title: "Control de facturación",
  now: {
    true: "Cada factura pasa por Control, que la revisa y le pone su código. Después Caja la cobra.",
    false: "Las facturas van directo a Caja, que les pone el código al cobrar.",
  },
  questions: {
    true: {
      title: "¿Pasar las facturas por Control?",
      hint: "Desde ahora, Caja no puede cobrar una factura hasta que Control le ponga su código. Las que ya están en Caja se cobran como hasta hoy.",
      confirmLabel: "Encender",
      busyLabel: "Encendiendo…",
    },
    false: {
      title: "¿Mandar las facturas directo a Caja?",
      hint: "Las que esperan en Control pasan a Caja en este momento, y Caja les pone el código al cobrar.",
      confirmLabel: "Apagar",
      busyLabel: "Apagando…",
    },
  },
  done: { true: "Desde ahora las facturas pasan por Control.", false: "Las facturas van directo a Caja." },
};

export default function FlowSwitches({ list, onMessage }) {
  // Null until it is known.
  const [control, setControl] = useState(null);
  const readControl = useCallback(async () => {
    const { data, error } = await isBillingControlOn();
    if (!error) setControl(data === true);
  }, []);
  useEffect(() => { void readControl(); }, [list.all, readControl]);

  return (
    <div className="ob-root op iv-flow-place">
      <FlowSwitchCard {...INVOICES} enabled={list.enabled} save={setInvoiceFlow} readLast={readLastFlowChange} onChanged={list.refresh} onMessage={onMessage} />
      {list.enabled && control !== null && (
        <FlowSwitchCard {...CONTROL} enabled={control} save={setBillingControl} readLast={readLastControlChange} onChanged={() => Promise.all([readControl(), list.refresh()])} onMessage={onMessage} />
      )}
    </div>
  );
}
