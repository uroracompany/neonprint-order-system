export default function TrackingDetails({ details, parts }) {
  return (
    <section className="ctrk-card" aria-labelledby="ctrk-details-title">
      <h2 id="ctrk-details-title">Tu pedido</h2>
      <dl className="ctrk-details">
        {details.map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {parts.length > 0 && (
        <>
          <h3 className="ctrk-parts-title">Partes de tu pedido</h3>
          <ul className="ctrk-parts">
            {parts.map((part) => (
              <li key={part.key}>
                <span>
                  <strong>{part.label}</strong>
                  {part.area && <small>{part.area}</small>}
                </span>
                <span className={`ctrk-tag is-${part.tone}`}>{part.statusLabel}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
