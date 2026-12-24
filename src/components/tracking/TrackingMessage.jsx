export default function TrackingMessage({ icon, title, onRetry = null, children }) {
  return (
    <section className="ctrk-card ctrk-message" role="alert">
      {icon}
      <h1>{title}</h1>
      <p>{children}</p>
      {onRetry && <button type="button" className="ctrk-button" onClick={onRetry}>Intentar de nuevo</button>}
    </section>
  );
}
