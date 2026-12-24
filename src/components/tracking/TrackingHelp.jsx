import { STORE_PHONE_DISPLAY, STORE_PHONE_URL, buildStoreWhatsAppUrl } from "../../utils/storeContact";
import { WhatsAppIcon } from "./TrackingIcons";

export default function TrackingHelp({ shortId = "" }) {
  const message = shortId
    ? `Hola, tengo una consulta sobre mi orden ${shortId}.`
    : "Hola, no puedo ver el seguimiento de mi pedido.";
  return (
    <section id="ayuda" className="ctrk-card ctrk-help" aria-labelledby="ctrk-help-title">
      <h2 id="ctrk-help-title">¿Tienes alguna duda?</h2>
      <p>{shortId ? `Escríbenos y menciona tu orden ${shortId}.` : "Escríbenos y te ayudamos a encontrar tu pedido."}</p>
      <a className="ctrk-button" href={buildStoreWhatsAppUrl(message)} target="_blank" rel="noopener noreferrer">
        <WhatsAppIcon />
        Escribir por WhatsApp
      </a>
      <a className="ctrk-button is-secondary" href={STORE_PHONE_URL}>Llamar al {STORE_PHONE_DISPLAY}</a>
    </section>
  );
}
