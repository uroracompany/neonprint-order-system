import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../supabaseClient";
import { loadClients, searchClients } from "../utils/clients";

const byName = (left, right) => String(left.name || "").localeCompare(String(right.name || ""), "es");
const mergeClients = (current, added) => [...new Map([...current, ...added].map((client) => [client.id, client])).values()].sort(byName);

// The clients to choose from in the windows of a section. Without `userId` it asks for nothing.
export function useClients(userId) {
  const [clients, setClients] = useState([]);
  const [clientsLoading, setClientsLoading] = useState(false);

  useEffect(() => {
    let current = true;
    setClients([]);
    if (!userId) return undefined;
    setClientsLoading(true);
    void loadClients(supabase).then((loaded) => {
      if (!current) return;
      setClients((known) => mergeClients(known, loaded));
      setClientsLoading(false);
    });
    return () => { current = false; };
  }, [userId]);

  const addClients = useCallback((added) => setClients((known) => mergeClients(known, added)), []);
  const search = useCallback(async (query) => {
    const found = await searchClients(supabase, query);
    addClients(found);
    return found;
  }, [addClients]);

  return { clients, clientsLoading, search, addClient: (client) => addClients([client]) };
}
