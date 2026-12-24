import { useState } from "react";

// The order that is open over a list: always its newest version. If a refresh leaves it out, the one that was being
// read stays, so that nothing closes in the person's hands.
export function useOpenOrder(orders) {
  const [opened, setOpened] = useState(null);
  const current = (opened && orders.find((order) => order.id === opened.id)) || opened;
  return [current, setOpened];
}
