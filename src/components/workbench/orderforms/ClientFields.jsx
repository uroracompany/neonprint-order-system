// Name and phone of a new client, with the warnings about clients that already exist. `client` is what useClientForm returns.
import { formatPhoneForDisplay } from "../../../utils/clients";
import BoardNote from "../BoardNote";

export default function ClientFields({ client, nameRef, nameLabel = "Nombre", useExistingLabel, onUseExisting }) {
  const { form, change, error, fieldErrors, sameName, samePhone, saving } = client;
  return (
    <>
      {error && <BoardNote>{Object.values(fieldErrors).find(Boolean) || error}</BoardNote>}
      <label className="bw-field">
        <span className="bw-label">{nameLabel}</span>
        <input
          ref={nameRef}
          className="bw-input"
          value={form.name}
          placeholder="Ej.: Panadería Sol"
          autoComplete="off"
          aria-invalid={Boolean(fieldErrors.name) || undefined}
          disabled={saving}
          onChange={(event) => change("name", event.target.value)}
        />
      </label>
      {sameName && !samePhone && (
        <BoardNote tone="sales" role="status">
          Ya tienes un cliente con ese nombre ({formatPhoneForDisplay(sameName.phone) || "sin teléfono"}). Si es otra persona, sigue.
        </BoardNote>
      )}
      <label className="bw-field">
        <span className="bw-label">Teléfono</span>
        <input
          className="bw-input"
          type="tel"
          value={form.phone}
          placeholder="809-000-0000"
          autoComplete="off"
          aria-invalid={Boolean(fieldErrors.phone) || undefined}
          disabled={saving}
          onChange={(event) => change("phone", event.target.value)}
        />
      </label>
      {samePhone && (
        <BoardNote tone="quote" role="status" action={{ label: useExistingLabel, onClick: () => onUseExisting(samePhone) }}>
          Ese número ya es de <b>{samePhone.name}</b>.
        </BoardNote>
      )}
    </>
  );
}
