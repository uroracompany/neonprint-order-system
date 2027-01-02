// The table of the orders of everybody, for the Semi-Administrador and Administración. `view`: as in SemiAdminCard.
import { doColumn } from "../admin/AdminColumns";
import "../admin/AdminTable.css";
import OrderHolder from "./OrderHolder";

/** `doLabel`: what its last column is called. myName: as in OrderHolder. */
export const getOrderColumns = (doLabel, myName) => [
  "client",
  "stage",
  {
    key: "holder",
    label: "Quién la tiene",
    widths: ["minmax(200px, 1fr)", "minmax(180px, 1fr)", "minmax(160px, 1fr)"],
    render: ({ view }) => <OrderHolder holder={view.holder} myName={myName} />,
  },
  "payment",
  "delivery",
  doColumn(doLabel),
];
