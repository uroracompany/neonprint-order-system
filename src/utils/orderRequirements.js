// What an order still lacks to go to Producción, as the database says it: the keys of private.order_missing (ADR 0023).
const listFormat = new Intl.ListFormat("es", { type: "conjunction" });
const WORDS = {
  client: "el cliente registrado",
  description: "lo que pidió el cliente",
  voucher: "el voucher",
  files: "el archivo final",
  file_details: "el nombre, el área o el tipo de un archivo",
  people: "quién lo produce",
};

/** "Falta el archivo final y quién lo produce"; empty when nothing is missing. */
export const describeMissing = (missing) => (missing?.length ? `Falta ${listFormat.format(missing.map((key) => WORDS[key]))}` : "");
