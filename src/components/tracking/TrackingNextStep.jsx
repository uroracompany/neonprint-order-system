import { Icons } from "../../utils/icons";

export default function TrackingNextStep({ text }) {
  return (
    <section className="ctrk-next" aria-labelledby="ctrk-next-title">
      <span className="ctrk-next__icon"><Icons.Bell width={20} height={20} aria-hidden="true" /></span>
      <div>
        <h2 id="ctrk-next-title">¿Qué sigue?</h2>
        <p>{text}</p>
      </div>
    </section>
  );
}
