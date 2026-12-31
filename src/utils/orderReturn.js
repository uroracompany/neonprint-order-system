// Who corrects an order that Caja sends back: its designer or, when the client brought the design and it has none, whoever created it.
export const getReturnTarget = (order) => (order?.order_design_type === "EXTERNAL_DESING" && !order.designer_id ? "sales" : "design");
