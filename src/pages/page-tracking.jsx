import { useEffect } from "react";
import { useParams } from "react-router-dom";
import ClientTracking from "../components/tracking/ClientTracking";

export default function PageTracking() {
  const { token } = useParams();

  useEffect(() => {
    document.title = "Seguimiento de tu pedido | NeonPrint";
  }, []);

  // The key gives each link its own state (see usePublicTracking).
  return <ClientTracking key={token} token={token} />;
}
