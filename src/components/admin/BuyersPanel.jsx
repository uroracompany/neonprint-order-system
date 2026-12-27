// Who bought in the month, new or coming back, and the good clients that stopped ordering.
// - buyers: { total, fresh, back }. gone: [{ id, name, phone, days }]. onSeeAll: the whole list of the ones that stopped.
import { LOST_AFTER_DAYS } from "../../utils/businessSummaryView";
import { buildClientWhatsAppUrl } from "../../utils/clientWhatsApp";
import { PersonLabel } from "../workbench/PersonOption";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import Panel from "./Panel";

const SHOWN = 3;
const MESSAGE = "Hola, le escribimos de Neon Print. Hace tiempo que no sabemos de usted. ¿Tiene algún trabajo en el que le podamos ayudar?";

export default function BuyersPanel({ monthName, buyers, gone, onSeeAll }) {
  const { total, fresh, back } = buyers;
  return (
    <Panel title="Clientes" hint={total ? `${total} ${total === 1 ? "compró" : "compraron"} en ${monthName}` : `Todavía nadie ha comprado en ${monthName}`}>
      {total > 0 && (
        <div className="ah-buyers">
          <div aria-hidden="true">
            {fresh > 0 && <i className="is-new" style={{ flex: fresh }} />}
            {back > 0 && <i style={{ flex: back }} />}
          </div>
          <p><b>{fresh}</b> {fresh === 1 ? "nuevo" : "nuevos"}</p>
          <p><b>{back}</b> {back === 1 ? "volvió a comprar" : "volvieron a comprar"}</p>
        </div>
      )}
      <div className="ah-gone">
        <h3>Dejaron de pedir</h3>
        {gone.length > SHOWN && <button type="button" className="op-link" onClick={onSeeAll}>Ver los {gone.length}</button>}
      </div>
      {gone.length ? (
        <ul className="ad-rows">
          {gone.slice(0, SHOWN).map((client) => {
            const href = buildClientWhatsAppUrl(client.phone, MESSAGE);
            return (
              <li key={client.id}>
                <PersonLabel name={client.name} detail={`Hace ${client.days} días`} />
                {href && <a className="op-button" href={href} target="_blank" rel="noopener noreferrer"><BoardIcon name="whatsapp" size={16} />Escribir</a>}
              </li>
            );
          })}
        </ul>
      ) : <p className="ah-say">Aquí salen los que pidieron 3 veces o más y llevan más de {LOST_AFTER_DAYS} días sin volver.</p>}
    </Panel>
  );
}
