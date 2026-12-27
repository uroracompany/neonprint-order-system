// Who corrects an order that Caja sends back: with the client's own design there is no designer, so it goes to Ventas.
export const getReturnTarget = (order) => (order?.order_design_type === "EXTERNAL_DESING" ? "sales" : "design");
