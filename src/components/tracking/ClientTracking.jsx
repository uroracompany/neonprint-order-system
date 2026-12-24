// Public page a customer opens to follow one order.
import { useEffect, useState } from "react";
import usePublicTracking from "../../hooks/usePublicTracking";
import { buildClientTracking } from "../../utils/clientTracking";
import { Icons } from "../../utils/icons";
import TrackingDetails from "./TrackingDetails";
import TrackingHelp from "./TrackingHelp";
import TrackingMessage from "./TrackingMessage";
import TrackingNextStep from "./TrackingNextStep";
import TrackingShell from "./TrackingShell";
import TrackingSkeleton from "./TrackingSkeleton";
import TrackingSummary from "./TrackingSummary";
import TrackingTimeline from "./TrackingTimeline";
import "./ClientTracking.css";

function TrackingContent({ tracking }) {
  const { status, order, events, updatedAt, refreshing, refreshFailed, rateLimited, refresh } = tracking;

  if (status === "loading") return null;
  if (status === "not_found") {
    return (
      <TrackingMessage icon={<Icons.Search width={32} height={32} aria-hidden="true" />} title="No encontramos este pedido">
        El enlace no es válido o el pedido ya no está disponible. Revisa que lo hayas abierto completo.
      </TrackingMessage>
    );
  }
  if (status === "error") {
    return (
      <TrackingMessage icon={<Icons.AlertCircle width={32} height={32} aria-hidden="true" />} title="No pudimos cargar tu pedido" onRetry={rateLimited ? null : refresh}>
        {rateLimited ? "Hay muchas consultas en este momento. Lo intentaremos de nuevo automáticamente." : "Revisa tu conexión e inténtalo de nuevo."}
      </TrackingMessage>
    );
  }

  const model = buildClientTracking(order, events);
  return (
    <>
      <TrackingSummary
        model={model}
        updatedAt={updatedAt}
        refreshing={refreshing}
        refreshFailed={refreshFailed}
        canRefresh={!refreshing && !rateLimited}
        onRefresh={refresh}
      />
      <div className={model.steps.length > 0 ? "ctrk-columns" : "ctrk-columns is-single"}>
        {model.steps.length > 0 && <TrackingTimeline steps={model.steps} partsProgress={model.partsProgress} />}
        <div className="ctrk-side">
          {model.nextStep && <TrackingNextStep text={model.nextStep} />}
          <TrackingDetails details={model.details} parts={model.parts} />
          <TrackingHelp shortId={model.shortId} />
        </div>
      </div>
    </>
  );
}

const SKELETON_LEAVE_MS = 400; // Same as ctrk-leave.

// Keeps the skeleton on top of the order while it fades out.
function useSkeleton(status) {
  const [left, setLeft] = useState(false);

  useEffect(() => {
    if (status !== "ready") return undefined;
    const timer = window.setTimeout(() => setLeft(true), SKELETON_LEAVE_MS);
    return () => {
      window.clearTimeout(timer);
      setLeft(false);
    };
  }, [status]);

  return { visible: status === "loading" || (status === "ready" && !left), leaving: status === "ready" };
}

export default function ClientTracking({ token }) {
  const tracking = usePublicTracking(token);
  const showsOrder = tracking.status === "ready";
  const skeleton = useSkeleton(tracking.status);

  return (
    <TrackingShell showHelp={showsOrder}>
      {skeleton.visible && <TrackingSkeleton leaving={skeleton.leaving} />}
      <TrackingContent tracking={tracking} />
      {!showsOrder && tracking.status !== "loading" && <TrackingHelp />}
    </TrackingShell>
  );
}
