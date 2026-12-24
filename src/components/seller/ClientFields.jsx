// Name and phone of a new client, with the warnings about clients that already exist. `client` is what useClientForm returns.
import { formatPhoneForDisplay } from "../../utils/clients";

export default function ClientFields({ client, nameRef, nameLabel = "Nombre", useExistingLabel, onUseExisting }) {
  const { form, change, error, fieldErrors, sameName, samePhone, saving } = client;
  return (
    <>
      {error && <p className="bw-note" data-tone="returned" role="alert">{Object.values(fieldErrors).find(Boolean) || error}</p>}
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
        <p className="bw-note" data-tone="sales" role="status">
          Ya tienes un cliente con ese nombre ({formatPhoneForDisplay(sameName.phone) || "sin teléfono"}). Si es otra persona, sigue.
        </p>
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
        <div className="bw-note" data-tone="quote" role="status">
          <span>Ese número ya es de <b>{samePhone.name}</b>.</span>
          <button type="button" onClick={() => onUseExisting(samePhone)}>{useExistingLabel}</button>
        </div>
      )}
    </>
  );
}
