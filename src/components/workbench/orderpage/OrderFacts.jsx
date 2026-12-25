// Short facts of a card, one per line: [[label, value]]. The ones without a value do not show.
export default function OrderFacts({ facts, children }) {
  return (
    <dl className="op-facts">
      {facts.map(([label, value]) => value && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      {children}
    </dl>
  );
}
