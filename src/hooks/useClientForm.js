// Registering a client: the fields, the warnings about clients that already exist and the save. The windows only draw it.
import { useCallback, useEffect, useState } from "react";
import { supabase as defaultClient } from "../../supabaseClient";
import { formatPhone, normalizeClientPhone, normalizeClientText, searchClients, validateClientForm } from "../utils/clients";
import { toUserMessage } from "../utils/userFacingError";

const EMPTY_FORM = { name: "", phone: "", email: "", address: "", notes: "" };
const MIN_PHONE_DIGITS = 3;
const NAME = { normalize: normalizeClientText, field: "name", minLength: 2 };
const PHONE = { normalize: normalizeClientPhone, field: "phone", minLength: 7 };

const startForm = (initialValues) => ({
  ...EMPTY_FORM,
  ...Object.fromEntries(Object.entries(initialValues || {}).map(([key, value]) => [key, key === "phone" ? formatPhone(value) : value || ""])),
});

// The client that already has this same name or phone, once the typing stops.
function useExistingClient(supabase, value, { normalize, field, minLength }, enabled) {
  const [match, setMatch] = useState(null);
  const wanted = normalize(value);
  const searches = enabled && wanted.length >= minLength;

  useEffect(() => {
    if (!searches) return undefined;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const found = await searchClients(supabase, value, 10);
        if (active) setMatch(found.find((client) => normalize(client?.[field]) === wanted) || null);
      } catch (error) {
        console.warn("No se pudo comprobar si el cliente ya existe:", error?.message || error);
      }
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [field, normalize, searches, supabase, value, wanted]);

  return searches && match && normalize(match[field]) === wanted ? match : null;
}

export default function useClientForm({
  active,
  supabase = defaultClient,
  userId,
  initialValues = null,
  createWithSemiAdminCommand = false,
  warnsAboutPhone = false,
}) {
  const [form, setForm] = useState(() => startForm(initialValues));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const sameName = useExistingClient(supabase, form.name, NAME, active);
  const samePhone = useExistingClient(supabase, form.phone, PHONE, active && warnsAboutPhone);

  const reset = useCallback((values = null) => {
    setForm(startForm(values));
    setError("");
    setFieldErrors({});
  }, []);

  useEffect(() => {
    if (active) reset(initialValues);
  }, [active, initialValues, reset]);

  const change = (field, value) => {
    setForm((current) => ({ ...current, [field]: field === "phone" ? formatPhone(value) : value }));
    setFieldErrors((current) => (current[field] ? { ...current, [field]: "" } : current));
    setError("");
  };

  // Resolves to { client, reusedExisting }, or to null when it could not be saved (the reason is in `error`).
  const save = async () => {
    const { payload, errors } = validateClientForm(form, { userId, includeCreatedBy: !createWithSemiAdminCommand });
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setError("Completa los campos obligatorios para guardar el cliente.");
      return null;
    }
    setSaving(true);
    setError("");
    setFieldErrors({});
    try {
      const digits = normalizeClientPhone(payload.phone);
      if (digits.length >= MIN_PHONE_DIGITS) {
        const found = await searchClients(supabase, payload.phone, 10);
        const existing = found.find((client) => normalizeClientPhone(client.phone) === digits);
        if (existing) return { client: existing, reusedExisting: true };
      }
      const { name, phone, email, address, notes } = payload;
      const { data, error: saveError } = createWithSemiAdminCommand
        ? await supabase.rpc("semi_admin_create_client", { p_client: { name, phone, email, address, notes } })
        : await supabase.from("clients").insert(payload).select().single();
      if (saveError) throw saveError;
      return { client: data, reusedExisting: false };
    } catch (saveError) {
      setError(toUserMessage(saveError, "No se pudo guardar el cliente.", { context: "CreateClientModal" }).message);
      return null;
    } finally {
      setSaving(false);
    }
  };

  return { form, change, save, saving, error, fieldErrors, sameName, samePhone };
}
