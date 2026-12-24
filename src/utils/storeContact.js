// Public store contact, as shown on neonprintrd.com.
const STORE_PHONE = "8097079634";

export const STORE_PHONE_DISPLAY = "(809) 707-9634";
export const STORE_PHONE_URL = `tel:+1${STORE_PHONE}`;

export const buildStoreWhatsAppUrl = (message) => (
  `https://wa.me/1${STORE_PHONE}?text=${encodeURIComponent(message)}`
);
