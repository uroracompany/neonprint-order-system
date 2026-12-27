export const DESIGNER_CARD_ROWS = 4;

export function countDesignerGridColumns(gridTemplateColumns) {
  const template = String(gridTemplateColumns || "").trim();
  if (!template || template === "none") return 0;
  return template.split(/\s+/).length;
}
