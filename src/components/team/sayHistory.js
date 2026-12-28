// The words of the charts of Productividad.
export const capitalize = (text) => text.replace(/^./, (letter) => letter.toUpperCase());
/** What a chart says to a screen reader. steps: of a department or a person, without the days that have not come. */
export const sayHistory = (name, steps) => `${name}: ${steps.filter(({ isAhead }) => !isAhead).map((step) => `${step.name}, ${step.text}`).join("; ")}`;
