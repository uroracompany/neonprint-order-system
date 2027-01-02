// The windows of the steps of the files of Producción: what is wrong with one, why it stops and who receives the last one in Entrega.
// - steps: useFileSteps. names: { [id]: name }. returns: what Entrega sent back, by order, or null. getOthers(item): what else its
//   machine could stop with it.
import LastFileWindow from "./LastFileWindow";
import ProblemWindow from "./ProblemWindow";
import StopWindow from "./StopWindow";

export default function WorkWindows({ steps, names, returns, getOthers = () => [] }) {
  const { saving, reporting, stopping, delivering } = steps;
  return (
    <>
      {delivering && <LastFileWindow item={delivering} returned={returns?.[delivering.file.order_id]} busy={saving.has(delivering.id)} onClose={steps.stopDelivering} onConfirm={steps.deliver} />}
      {reporting && <ProblemWindow item={reporting} designer={names[reporting.order.order.designer_id]} busy={saving.has(reporting.id)} onConfirm={steps.report} onClose={steps.stopReporting} />}
      {stopping && <StopWindow item={stopping} others={getOthers(stopping)} busy={saving.has(stopping.id)} onConfirm={steps.stop} onClose={steps.cancelStop} />}
    </>
  );
}
