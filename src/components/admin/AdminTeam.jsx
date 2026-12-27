// Equipo: Personas, who works in the shop, and Productividad, how much each one does. `tab`: which of the two is seen.
import { useState } from "react";
import TeamPeople from "../team/TeamPeople";
import TeamProductivity from "../team/TeamProductivity";

export default function AdminTeam({ userId, tab, onTab, onMessage }) {
  // The department of Productividad, which can be chosen from Personas.
  const [part, setPart] = useState("all");
  if (tab === "productivity") return <TeamProductivity part={part} onPart={setPart} />;
  const see = (department) => {
    setPart(department);
    onTab("productivity");
  };
  return <TeamPeople userId={userId} onSee={see} onMessage={onMessage} />;
}
