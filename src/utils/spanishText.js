// Many server messages (RPC errors, notification titles) were written without accents. Rewriting every SQL function a
// week before go-live is riskier than fixing the text where it is shown, so user-facing text passes through this list.
// Only words that are never correct without the accent are listed, so a correct sentence is never changed
// ("esta orden" is valid Spanish, so "esta" is fixed only in "no esta").
const ACCENT_FIXES = [
  [/\b([Pp])roduccion\b/g, "$1roducción"],
  [/\b([Tt])erminacion\b/g, "$1erminación"],
  [/\b([Rr])evision\b/g, "$1evisión"],
  [/\b([Ff])acturacion\b/g, "$1acturación"],
  [/\b([Aa])signacion(es)?\b/g, (_, a, plural) => (plural ? `${a}signaciones` : `${a}signación`)],
  [/\b([Ii])nformacion\b/g, "$1nformación"],
  [/\b([Aa])ccion\b/g, "$1cción"],
  [/\b([Cc])redito\b/g, "$1rédito"],
  [/\b([Nn])umero\b/g, "$1úmero"],
  [/\b([Tt])elefono\b/g, "$1eléfono"],
  [/\b([Ii])nvalid([oa]s?)\b/g, "$1nválid$2"],
  [/\b([Vv])alid([oa]s?)\b/g, "$1álid$2"],
  [/\b([Oo])rdenes\b/g, (_, o) => (o === "O" ? "Órdenes" : "órdenes")],
  [/\barea(s)?\b/g, "área$1"],
  [/\bArea(s)?\b/g, "Área$1"],
  [/\b([Nn])o esta\b/g, "$1o está"],
  [/\bFalta los\b/g, "Faltan los"],
  [/\bDiseno\b/g, "Diseño"],
  [/\bdiseno\b/g, "diseño"],
  // Day 6: past-tense verbs that are nouns without the accent; fixed only in the status sentences the server writes.
  [/\bcambio de ([Ee]n [A-Za-zÁÉÍÓÚáéíóúñ]+|[A-ZÁÉÍÓÚ][a-záéíóúñ]+) a\b/g, "cambió de $1 a"],
  [/\bpaso a (Producción|Control de caja|Caja|Entrega|Diseño|Terminación|Completada|Entregada)\b/g, "pasó a $1"],
  [/\besta (lista|listo) para\b/g, "está $1 para"],
  [/\bregreso de (Producción|Control de caja|Caja|Entrega|Diseño)\b/g, "regresó de $1"],
];

// Order codes are shown upper case everywhere (#A4236F4B); several server messages write them in lower case.
const ORDER_CODE_PATTERN = /#([0-9a-f]{8})\b/g;

export const fixSpanishAccents = (value) => {
  if (typeof value !== "string" || value === "") return value;
  return ACCENT_FIXES
    .reduce((text, [pattern, replacement]) => text.replace(pattern, replacement), value)
    .replace(ORDER_CODE_PATTERN, (_, code) => `#${code.toUpperCase()}`);
};
