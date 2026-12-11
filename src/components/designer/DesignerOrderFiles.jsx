import { useEffect, useRef, useState } from "react";
import { supabase } from "../../../supabaseClient";
import FileCard from "../FileCard";
import FileUploadZone from "../ui/FileUploadZone";
import { useSecureFileUrl } from "../../hooks/useSecureFileUrl";
import { requiresOrderAssetGateway } from "../../utils/fileAccess";
import { buildStorageSafeFileName, uploadOrderAsset } from "../../utils/uploadOrderAsset";
import { PRODUCTION_AREAS } from "../../utils/constants";
import { loadActiveProducers, loadProductionAreaOptions } from "../../utils/productionAssignmentOptions";
import { Icons } from "../../utils/icons";
import "./DesignerOrderFiles.css";

export function OrderFileThumbnail({ url, name, type, active = true }) {
  const [failed, setFailed] = useState(false);
  const image = type?.startsWith("image/") || /\.(png|jpe?g|webp|gif|avif)$/i.test(name);
  const managed = requiresOrderAssetGateway(url);
  const { resolvedUrl } = useSecureFileUrl(active && image && managed ? url : null, { variant: "preview" });
  const source = active && image && !failed ? (managed ? resolvedUrl : url) : null;
  return (
    <div className="designer-file-thumbnail">
      {source ? <img src={source} alt="" loading="lazy" onError={() => setFailed(true)} /> : <Icons.File />}
    </div>
  );
}

export default function DesignerOrderFiles({ orderId, files, areaAssignments = [], editable, refresh, onReview, onDetails, onBusyChange, visible = true }) {
  const [tasks, setTasks] = useState({});
  const [reviewError, setReviewError] = useState("");
  const [areas, setAreas] = useState(PRODUCTION_AREAS);
  const [assignment, setAssignment] = useState(null);
  const [producerOptions, setProducerOptions] = useState({ loading: false, users: [], error: "" });
  const producerRequest = useRef(0);
  const active = useRef(new Set());
  const update = (key, value) => setTasks((current) => ({ ...current, [key]: value }));

  useEffect(() => {
    onBusyChange?.(Boolean(assignment) || Object.values(tasks).some((task) => task.running));
  }, [assignment, onBusyChange, tasks]);

  useEffect(() => {
    if (!editable || !visible) return;
    let current = true;
    loadProductionAreaOptions().then((options) => {
      if (current) setAreas(options);
    }).catch(() => {});
    return () => { current = false; };
  }, [editable, visible]);

  const loadProducers = async (areaCode) => {
    const request = ++producerRequest.current;
    setProducerOptions({ loading: true, users: [], error: "" });
    try {
      const area = areas.find(({ code }) => code === areaCode);
      const users = await loadActiveProducers(area?.role ? [area.role] : []);
      if (request === producerRequest.current) setProducerOptions({ loading: false, users, error: "" });
    } catch {
      if (request === producerRequest.current) {
        setProducerOptions({ loading: false, users: [], error: "No se pudieron cargar los responsables." });
      }
    }
  };

  const dismissAssignment = () => {
    producerRequest.current += 1;
    if (assignment) {
      setTasks((current) => {
        const next = { ...current };
        if (!next[assignment.task.key]?.running) delete next[assignment.task.key];
        return next;
      });
    }
    setAssignment(null);
  };

  const chooseProducer = (task, area) => {
    setAssignment({ task, area });
    void loadProducers(area);
  };

  const execute = async (task) => {
    if (active.current.has(task.key)) return;
    active.current.add(task.key);
    update(task.key, { ...task, running: true });
    let orderFileId = task.orderFileId;
    try {
      if (task.file && !orderFileId) {
        const uploaded = await uploadOrderAsset({
          bucket: "order-docs",
          path: task.path,
          file: task.file,
          returnMetadata: true,
          onProgress: (progress) => update(task.key, { ...task, running: true, progress }),
        });
        orderFileId = uploaded.fileId;
        if (!orderFileId) throw new Error("No se pudo identificar el archivo subido.");
      }
      const { error } = await supabase.rpc("designer_mutate_order_file", {
        p_order_id: orderId,
        p_action: task.action,
        p_file_id: task.target?.productionFile?.id ?? null,
        p_order_file_id: orderFileId ?? null,
        p_area_code: task.area ?? null,
        p_expected_url: task.target?.url ?? null,
        p_assigned_to: task.assignedTo ?? null,
      });
      if (error) throw error;
      await refresh?.();
      setTasks((current) => {
        const next = { ...current };
        delete next[task.key];
        return next;
      });
    } catch (error) {
      if (error?.message === "PRODUCTION_ASSIGNEE_REQUIRED") {
        const area = task.area || task.target?.productionFile?.production_area_code;
        if (area) {
          update(task.key, { ...task, orderFileId, running: false, error: null });
          chooseProducer({ ...task, orderFileId }, area);
          return;
        }
      }
      update(task.key, { ...task, orderFileId, running: false, error: "No se pudo guardar el cambio." });
    } finally {
      active.current.delete(task.key);
    }
  };

  const submitWithArea = (task, area) => {
    if (area && !areaAssignments.some((entry) => entry.production_area_code === area && entry.assigned_to)) {
      chooseProducer(task, area);
      return;
    }
    void execute(task);
  };

  const upload = (file, target = null) => submitWithArea({
    key: target?.productionFile?.id || crypto.randomUUID(),
    action: target ? "replace" : "add",
    file,
    target,
    path: `orders/${orderId}/files/${crypto.randomUUID()}-${buildStorageSafeFileName(file)}`,
  }, target?.productionFile?.production_area_code);

  return (
    <section aria-label="Archivos de producción">
      {editable && <FileUploadZone mode="attachment" multiple buttonLabel="Agregar archivos" onFilesAccepted={(selected) => {
        for (const file of selected) void upload(file);
      }} />}
      {files.length === 0 && <p>Aún no hay archivos de producción.</p>}
      <div className="designer-file-grid">
        {files.map((asset) => {
          const file = asset.productionFile;
          const name = file?.filename || asset.name;
          const task = tasks[file?.id];
          const canChange = editable && Boolean(file);
          return (
            <div className="designer-file-tile" key={file?.id || asset.url}>
              <OrderFileThumbnail key={asset.url} url={asset.url} name={name} active={visible} />
              <FileCard name={name} referenceName={name} url={asset.url} actions={[
                { title: "Ver archivo", ariaLabel: `Ver ${name}`, icon: <Icons.Eye />, onClick: async () => {
                  setReviewError("");
                  try {
                    await onReview?.({ url: asset.url, name, type: file?.mime_type });
                  } catch {
                    setReviewError("No se pudo abrir el archivo. Inténtalo nuevamente.");
                  }
                } },
                ...(onDetails && file?.production_area_code ? [{
                  title: "Detalles de producción", ariaLabel: `Detalles de producción de ${name}`,
                  icon: <Icons.Edit />, onClick: () => onDetails(asset),
                }] : []),
                ...(canChange ? [{
                  title: "Eliminar archivo", ariaLabel: `Eliminar ${name}`, icon: <Icons.Trash />, disabled: Boolean(task?.running),
                  onClick: () => execute({ key: file.id, action: "remove", target: asset }),
                }] : []),
              ]} />
              {canChange && (
                <>
                  <FileUploadZone mode="attachment" replaceMode variant="compact" buttonLabel="Reemplazar" disabled={Boolean(task?.running)}
                    onFilesAccepted={(selected) => selected[0] && upload(selected[0], asset)} />
                  <select aria-label={`Área de producción de ${name}`} value={file.production_area_code || ""}
                    disabled={Boolean(task?.running)}
                    onChange={(event) => {
                      const area = event.target.value;
                      submitWithArea({ key: file.id, action: "area", target: asset, area }, area);
                    }}>
                    <option value="" disabled>Área de producción</option>
                    {areas.map(({ code, label }) => <option key={code} value={code}>{label}</option>)}
                  </select>
                  {assignment?.task.key === file.id && (
                    <div className="designer-file-assignment">
                      <label>
                        Responsable de {areas.find(({ code }) => code === assignment.area)?.label || assignment.area}
                        <select value="" disabled={producerOptions.loading}
                          onChange={(event) => {
                            const assignedTo = event.target.value;
                            const task = assignment.task;
                            dismissAssignment();
                            if (assignedTo) void execute({ ...task, assignedTo });
                          }}>
                          <option value="" disabled>Selecciona un responsable</option>
                          {producerOptions.users.map((user) => <option key={user.id} value={user.id}>{user.name || user.email || "Usuario de Producción"}</option>)}
                        </select>
                      </label>
                      {producerOptions.loading && <span role="status">Cargando responsables…</span>}
                      {producerOptions.error && (
                        <div role="alert">
                          {producerOptions.error} <button type="button" onClick={() => loadProducers(assignment.area)}>Reintentar</button>
                        </div>
                      )}
                      {!producerOptions.loading && !producerOptions.error && producerOptions.users.length === 0 && (
                        <p>No hay responsables activos para esta área.</p>
                      )}
                      <button type="button" onClick={dismissAssignment}>Cancelar asignación</button>
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
      {reviewError && <p role="alert">{reviewError}</p>}
      {Object.values(tasks).filter((task) => task.running || task.error).map((task) => (
        <div className="designer-file-task" key={task.key} role={task.error ? "alert" : "status"}>
          <span>{task.file?.name || task.target?.name} {task.error || "Guardando…"}</span>
          {task.running && task.file && (
            <progress aria-label="Progreso de subida" max={100} value={typeof task.progress === "number" ? task.progress : undefined} />
          )}
          {task.error && <button type="button" onClick={() => execute({ ...task, error: null })}>Reintentar</button>}
        </div>
      ))}
    </section>
  );
}
