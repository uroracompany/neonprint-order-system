// The address of Administración: ?tab= says the part and what is seen in it. The names are the ones of always, so that old links work.
export const ADMIN_TAB_PARAM = "tab";

/** The parts of Administración, as they go side by side. The first of its `tabs` is what each one opens with. */
export const ADMIN_PARTS = [
  { id: "home", label: "Inicio", icon: "home", tabs: ["overview"] },
  { id: "orders", label: "Órdenes", icon: "orders", tabs: ["orders"] },
  { id: "clients", label: "Clientes", icon: "people", tabs: ["clients"] },
  { id: "money", label: "Cobros", icon: "cash", tabs: ["credits", "invoices"] },
  { id: "team", label: "Equipo", icon: "team", tabs: ["users", "productivity"] },
  { id: "shop", label: "Taller", icon: "print", tabs: ["production", "materials", "terminations"] },
  { id: "analytics", label: "Analítica", icon: "chart", tabs: ["analytics"] },
];

const adminTabs = new Set(ADMIN_PARTS.flatMap((part) => part.tabs));

export const getAdminPart = (tab) => ADMIN_PARTS.find((part) => part.tabs.includes(tab)) || ADMIN_PARTS[0];

export const getAdminTabFromSearch = (search = "") => {
  const tab = new URLSearchParams(search).get(ADMIN_TAB_PARAM);
  return adminTabs.has(tab) ? tab : "overview";
};

/** `invoice`: the one that opens in Facturas. */
export const getAdminTabSearch = (search = "", tab = "overview", { invoice = null } = {}) => {
  const params = new URLSearchParams(search);
  // The order and the invoice that are open belong to where they were opened.
  params.delete("orderId");
  params.delete("order");
  if (tab !== "invoices") params.delete("invoice");
  else if (invoice) params.set("invoice", invoice);
  if (tab === "overview" || !adminTabs.has(tab)) {
    params.delete(ADMIN_TAB_PARAM);
  } else {
    params.set(ADMIN_TAB_PARAM, tab);
  }
  const nextSearch = params.toString();
  return nextSearch ? `?${nextSearch}` : "";
};
