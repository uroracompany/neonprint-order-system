// WhatsApp needs the country code; clients are saved with their ten local digits (809, 829, 849).
export function buildClientWhatsAppUrl(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  return `https://wa.me/${digits.length === 10 ? `1${digits}` : digits}`;
}
