// Name and phone of a new client, with the warnings about clients that already exist. `client` is what useClientForm returns.
import { formatPhone } from "../../utils/clients";

export default function ClientFields({ client, nameRef, nameLabel = "Nombre", useExistingLabel, onUseExisting }) {
  const { form, change, error, fieldErrors, sameName, samePhone, saving } = client;
  return (
    <>
      {error && <p className="sw-note" data-tone="returned" role="alert">{Object.values(fieldErrors).find(Boolean) || error}</p>}
      <label className="sw-field">
        <span className="sw-label">{nameLabel}</span>
        <input
          ref={nameRef}
          className="sw-input"
          value={form.name}
          placeholder="Ej.: Panadería Sol"
          autoComplete="off"
          aria-invalid={Boolean(fieldErrors.name) || undefined}
          disabled={saving}
          onChange={(event) => change("name", event.target.value)}
        />
      </label>
      {sameName && !samePhone && (
        <p className="sw-note" data-tone="sales" role="status">
          Ya tienes un cliente con ese nombre ({formatPhone(sameName.phone) || "sin teléfono"}). Si es otra persona, sigue.
        </p>
      )}
      <label className="sw-field">
        <span className="sw-label">Teléfono</span>
        <input
          className="sw-input"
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
        <div className="sw-note" data-tone="quote" role="status">
          <span>Ese número ya es de <b>{samePhone.name}</b>.</span>
          <button type="button" onClick={() => onUseExisting(samePhone)}>{useExistingLabel}</button>
        </div>
      )}
    </>
  );
}
