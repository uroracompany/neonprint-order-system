import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../../supabaseClient";
import FileUploadZone from "../ui/FileUploadZone";
import { uploadOrderAsset, buildStorageSafeFileName } from "../../utils/uploadOrderAsset";
import { loadActiveProducers, loadProductionAreaOptions } from "../../utils/productionAssignmentOptions";
import { useSecureFileUrl } from "../../hooks/useSecureFileUrl";
import { usePdfThumbnail } from "../../hooks/usePdfThumbnail";
import { Icons } from "../../utils/icons";
import { toUserMessage } from "../../utils/userFacingError";
import { resolveOrderAssetUrl } from "../../utils/fileAccess";
import { createFileThumbnail, createThumbnailFromUrl, getThumbnailKind, isTooLargeForRemoteThumbnail } from "../../utils/fileThumbnail";
import { cacheThumbnail, enqueueThumbnailJob, getCachedThumbnail, loadOrderThumbnails, saveOrderThumbnail } from "../../utils/orderFileThumbnails";
import "./DesignerOrderFiles.css";

export function OrderFileThumbnail({ url, name = "Archivo", className = "", sizeBytes }) {
  // Formats the browser cannot draw (AI, PSD, CDR...) show their extension: requesting a URL would only download
  // the whole original into an <img> that fails. PDFs have no light server preview, so a large one is skipped too.
  const kind = getThumbnailKind(name);
  const drawable = kind !== "unsupported" && !(kind === "pdf" && isTooLargeForRemoteThumbnail({ url, sizeBytes }));
  const { resolvedUrl, loading, error } = useSecureFileUrl(drawable ? url : null, { variant: "preview" });
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => { setImageFailed(false); }, [resolvedUrl]);
  const isPdf = /\.pdf$/i.test(name);
  const canShow = Boolean(resolvedUrl) && !error && !imageFailed;
  const pdf = usePdfThumbnail(isPdf && canShow ? resolvedUrl : null, isPdf ? url : null);
  const imageSrc = isPdf ? pdf.image : (canShow ? resolvedUrl : null);
  const busy = loading || (isPdf && canShow && pdf.loading);
  return <div className={`designer-file-thumbnail ${className}`}>
    {busy && <span className="designer-file-skeleton" aria-label="Cargando vista previa" />}
    {imageSrc && <img src={imageSrc} alt={name} loading="lazy" onError={() => setImageFailed(true)} />}
    {!busy && !imageSrc && <span className="designer-file-type">{name.split(".").pop()?.toUpperCase() || "FILE"}</span>}
  </div>;
}

const fileExtension = (name = "") => name.split(".").pop()?.toUpperCase() || "FILE";

/**
 * Instant thumbnail: paints a stored WebP (data URL, blur-up from a tiny
 * placeholder). Files that do not have one yet are rendered once in the browser
 * when they scroll into view, then saved so the next visit is instant.
 */
function DesignerFileThumb({ file, thumbnail, onGenerated }) {
  const ref = useRef(null);
  const [inView, setInView] = useState(typeof IntersectionObserver === "undefined");
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const fileId = file.orderFile?.id;
  // A large file keeps the thumbnail saved when it was uploaded; without one it shows its extension.
  const unsupported = getThumbnailKind(file.name) === "unsupported"
    || isTooLargeForRemoteThumbnail({ url: file.url, sizeBytes: file.orderFile?.size_bytes });

  useEffect(() => {
    if (inView || !ref.current) return undefined;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setInView(true); }, { rootMargin: "120px" });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [inView]);

  useEffect(() => {
    if (thumbnail || !inView || !fileId || unsupported || failed) return undefined;
    let live = true;
    enqueueThumbnailJob(async () => {
      const url = await resolveOrderAssetUrl(file.url, { expiresIn: 120 });
      const generated = await createThumbnailFromUrl(url, file.name);
      if (!live) return;
      if (generated) onGenerated(file, generated); else setFailed(true);
    });
    return () => { live = false; };
  }, [thumbnail, inView, fileId, unsupported, failed, file, onGenerated]);

  return <div ref={ref} className="designer-file-thumbnail">
    {thumbnail?.lqip && !loaded && <span className="designer-file-lqip" style={{ backgroundImage: `url(${thumbnail.lqip})` }} aria-hidden="true" />}
    {thumbnail && <img ref={(element) => { if (element?.complete && element.naturalWidth) setLoaded(true); }} className={`designer-file-thumb-img${loaded ? " is-loaded" : ""}`} src={thumbnail.dataUrl} alt={file.name} decoding="async" onLoad={() => setLoaded(true)} />}
    {!thumbnail && !unsupported && !failed && <span className="designer-file-skeleton" aria-label="Cargando vista previa" />}
    {!thumbnail && (unsupported || failed) && <span className="designer-file-type" data-kind={unsupported ? "other" : "failed"}>{fileExtension(file.name)}</span>}
  </div>;
}

const rpc = async (name, args) => {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
};

const getProductionFile = (file) => file.productionFile || file;
const fileKey = (file) => getProductionFile(file).id || file.url;

export default function DesignerOrderFiles({ orderId, files = [], areaAssignments = [], visible = true, editable = false, refresh, onReview, onBusyChange, onActivityChange }) {
  const [areas, setAreas] = useState([]);
  const [producers, setProducers] = useState([]);
  const [uploading, setUploading] = useState([]);
  const [saving, setSaving] = useState({});
  const [errors, setErrors] = useState({});
  const [drafts, setDrafts] = useState({});
  const [loadError, setLoadError] = useState("");
  const [justLoaded, setJustLoaded] = useState(() => new Set());
  const [thumbs, setThumbs] = useState(() => new Map());
  // The whole Files tab is a drop target: a real file dropped on any row, the toolbar or the blank area is added.
  const sectionRef = useRef(null);
  const [dropActive, setDropActive] = useState(false);

  const addThumbnail = useCallback((fileId, thumbnail) => {
    cacheThumbnail(fileId, thumbnail);
    setThumbs((current) => new Map(current).set(fileId, thumbnail));
  }, []);

  useEffect(() => {
    if (!visible) return undefined;
    let live = true;
    loadOrderThumbnails(orderId).then((rows) => {
      if (!live || !rows.length) return;
      setThumbs((current) => { const next = new Map(current); rows.forEach(({ fileId, thumbnail }) => next.set(fileId, thumbnail)); return next; });
    });
    return () => { live = false; };
  }, [orderId, visible]);

  const handleGeneratedThumbnail = useCallback((file, thumbnail) => {
    const fileId = file.orderFile?.id;
    if (!fileId) return;
    addThumbnail(fileId, thumbnail);
    if (editable) saveOrderThumbnail({ orderId, fileId, thumbnail });
  }, [addThumbnail, editable, orderId]);

  useEffect(() => {
    let live = true;
    Promise.resolve().then(async () => {
      const options = await loadProductionAreaOptions();
      const users = await loadActiveProducers([...new Set(options.map((area) => area.role).filter(Boolean))]);
      if (live) { setAreas(options); setProducers(users); }
    }).catch(() => { if (live) setLoadError("No se pudieron cargar las áreas y responsables."); });
    return () => { live = false; };
  }, []);

  // A failed upload is not work in progress: it must not keep "Enviar a caja" disabled.
  const busy = uploading.some((item) => !item.error) || Object.keys(saving).length > 0;

  const savedValue = useCallback((file) => {
    const row = getProductionFile(file);
    const assignment = areaAssignments.find((item) => item.production_area_code === row.production_area_code && item.assigned_to);
    const area = areas.find((item) => item.code === row.production_area_code);
    const responsible = producers.some((user) => user.id === assignment?.assigned_to && user.role === area?.role)
      ? assignment.assigned_to : "";
    return { name: row.public_label || "", area: row.production_area_code || "", responsible };
  }, [areaAssignments, areas, producers]);

  const valueFor = (file) => drafts[fileKey(file)] || savedValue(file);
  // A file is only persisted when name, area and responsible are all set and consistent.
  const isComplete = (value) => {
    const area = areas.find((item) => item.code === value.area);
    return Boolean(value.name.trim() && area && producers.some((user) => user.id === value.responsible && user.role === area.role));
  };
  const isValid = (file) => isComplete(valueFor(file));
  const sameValue = (a, b) => a.name.trim() === b.name.trim() && a.area === b.area && a.responsible === b.responsible;
  const isDirty = (file) => Boolean(drafts[fileKey(file)]) && !sameValue(drafts[fileKey(file)], savedValue(file));
  const commit = (file, value) => { if (isComplete(value) && !sameValue(value, savedValue(file))) save(file, value); };
  const discardDraft = (file) => {
    const key = fileKey(file);
    setDrafts((current) => { const next = { ...current }; delete next[key]; return next; });
    setErrors((current) => ({ ...current, [key]: "" }));
  };

  const save = async (file, value) => {
    const key = fileKey(file), row = getProductionFile(file);
    setSaving((current) => ({ ...current, [key]: true }));
    setErrors((current) => ({ ...current, [key]: "" }));
    try {
      if (!row.id) throw new Error("Este archivo aún no tiene un registro editable. Actualiza la orden para sincronizarlo.");
      await rpc("designer_configure_order_file", {
        p_order_id: orderId, p_file_id: row.id, p_expected_url: file.url,
        p_area_code: value.area || null, p_assigned_to: value.responsible || null,
        p_public_label: value.name.trim() || null,
      });
      await refresh?.();
    } catch (error) {
      setErrors((current) => ({ ...current, [key]: error.message || "No se pudo guardar. Vuelve a intentarlo." }));
    } finally { setSaving((current) => { const next = { ...current }; delete next[key]; return next; }); }
  };

  const update = (file, field, value) => {
    const key = fileKey(file), next = { ...valueFor(file), [field]: value };
    if (field === "area") {
      const area = areas.find((item) => item.code === value);
      const assigned = areaAssignments.find((item) => item.production_area_code === value)?.assigned_to;
      const areaProducers = producers.filter((user) => user.role === area?.role);
      // Keep the area's existing owner; with a single active producer there is nothing to choose.
      next.responsible = areaProducers.some((user) => user.id === assigned)
        ? assigned
        : areaProducers.length === 1 ? areaProducers[0].id : "";
    }
    setDrafts((current) => ({ ...current, [key]: next }));
    if (field !== "name") commit(file, next);
  };

  const addFiles = async (selected) => {
    const jobs = Array.from(selected || []).map((entry) => entry?.file && entry?.key
      ? entry
      : ({ key: `${Date.now()}-${Math.random()}`, file: entry, progress: null, error: "", uploaded: null }));
    if (!jobs.length) return;
    const jobKeys = new Set(jobs.map((job) => job.key));
    setUploading((current) => [...current.filter((item) => !jobKeys.has(item.key)), ...jobs.map((job) => ({ ...job, error: "", active: false }))]);
    // Build every local thumbnail right away (no network): the card shows a real preview while it uploads.
    jobs.forEach((job) => {
      job.thumbPromise ||= createFileThumbnail(job.file);
      job.thumbPromise.then((thumbnail) => {
        if (thumbnail) setUploading((current) => current.map((item) => item.key === job.key ? { ...item, preview: thumbnail } : item));
      });
    });
    for (const job of jobs) {
      setUploading((current) => current.map((item) => item.key === job.key ? { ...item, active: true, error: "" } : item));
      const path = job.path || `orders/${orderId}/${buildStorageSafeFileName(job.file, "design-")}`;
      let uploaded = job.uploaded;
      try {
        if (!uploaded) uploaded = await uploadOrderAsset({ bucket: "order-docs", path, file: job.file, returnMetadata: true,
          onProgress: (progress) => setUploading((current) => current.map((item) => item.key === job.key ? { ...item, progress } : item)) });
        if (!uploaded?.fileId) throw new Error("La carga terminó, pero no se pudo registrar el archivo.");
        job.uploaded = uploaded; job.path = path;
        await rpc("designer_mutate_order_file", { p_order_id: orderId, p_action: "add", p_order_file_id: uploaded.fileId,
          p_public_label: "", p_area_code: null, p_assigned_to: null, p_file_id: null, p_expected_url: null });
        const { data: row, error: rowError } = await supabase.from("order_production_files").select("id,url")
          .eq("order_id", orderId).eq("order_file_id", uploaded.fileId).single();
        if (rowError) throw rowError;
        await rpc("designer_configure_order_file", { p_order_id: orderId, p_file_id: row.id, p_expected_url: row.url,
          p_public_label: null, p_area_code: null, p_assigned_to: null });
        setJustLoaded((current) => new Set(current).add(row.id));
        const localThumbnail = await job.thumbPromise;
        if (localThumbnail) { addThumbnail(uploaded.fileId, localThumbnail); saveOrderThumbnail({ orderId, fileId: uploaded.fileId, thumbnail: localThumbnail }); }
        await refresh?.();
        setUploading((current) => current.filter((item) => item.key !== job.key));
      } catch (error) {
        setUploading((current) => current.map((item) => item.key === job.key ? { ...item, uploaded, path, error: error.message || "No se pudo subir el archivo." } : item));
      }
    }
  };

  const removeFile = async (file) => {
    const row = getProductionFile(file), key = fileKey(file);
    setSaving((current) => ({ ...current, [key]: true }));
    try {
      if (row.id) {
        await rpc("designer_mutate_order_file", { p_order_id: orderId, p_action: "remove", p_file_id: row.id,
          p_order_file_id: row.order_file_id || null, p_expected_url: file.url, p_area_code: null, p_assigned_to: null, p_public_label: null });
      } else if (file.orderFile?.id) {
        // Uploaded but never attached to the order (no production row): discard it by its storage record.
        await rpc("designer_remove_unattached_order_file", { p_order_id: orderId, p_order_file_id: file.orderFile.id });
      } else {
        throw new Error("Este archivo aún no tiene un registro editable. Actualiza la orden para sincronizarlo.");
      }
      await refresh?.();
    } catch (error) { setErrors((current) => ({ ...current, [key]: toUserMessage(error, "No se pudo eliminar.", { context: "designer-remove-file" }).message })); }
    finally { setSaving((current) => { const next = { ...current }; delete next[key]; return next; }); }
  };

  const configuredCount = useMemo(() => files.filter(isValid).length, [files, drafts, areas, producers, areaAssignments]);
  const blockSend = busy || (editable && (files.length === 0 || configuredCount !== files.length || Boolean(loadError)));
  useEffect(() => { onBusyChange?.(blockSend); }, [blockSend, onBusyChange]);
  // `blockSend` also covers "missing/unconfigured files"; `busy` is only a real upload/save in progress.
  useEffect(() => { onActivityChange?.(busy); }, [busy, onActivityChange]);
  const emptyContent = <div className="designer-file-drop-copy"><Icons.Upload /><strong>Pega o arrastra tus archivos aquí</strong><span>Haz doble clic para elegir archivos desde tu ordenador.</span></div>;

  if (!visible) return null;
  return <section ref={sectionRef} className={`designer-order-files${dropActive ? " is-drop-target" : ""}`} aria-label="Archivos de producción">
    <div className="designer-order-files__toolbar"><div><strong>{files.length} archivo{files.length === 1 ? "" : "s"} de producción</strong><span className={`designer-order-files__save-state${busy ? " is-saving" : ""}`} role="status" aria-live="polite">{busy ? <><span className="designer-order-files__save-spinner" aria-hidden="true" />Guardando…</> : <><Icons.Check aria-hidden="true" />Guardado automático</>}</span></div>
    </div>
    {loadError && <p role="alert" className="designer-file-error">{loadError}</p>}
    {files.length === 0 && <FileUploadZone multiple doubleClickToSelect className="designer-file-empty-drop" dropScopeRef={editable ? sectionRef : undefined} onScopeDragChange={setDropActive} onFilesAccepted={addFiles}>{emptyContent}</FileUploadZone>}
    <div className="designer-file-list">
      {uploading.map((item) => {
        const pct = Number.isFinite(item.progress) ? Math.max(0, Math.min(100, Math.round(item.progress))) : null;
        const state = item.error ? "is-error" : item.active ? (pct === null ? "is-indeterminate" : "is-uploading-active") : "is-queued";
        const ext = item.file.name.split(".").pop()?.toUpperCase() || "FILE";
        const status = item.error || (item.active ? `Subiendo ${item.file.name}${pct === null ? "…" : ` · ${pct}%`}` : `En cola · ${item.file.name}`);
        return <article className={`designer-file-row is-uploading ${state}`} key={item.key} aria-busy={!item.error} style={{ "--upload-progress": `${pct ?? 0}%` }}>
          <div className="designer-file-thumbnail">{item.preview
            ? <img className="designer-file-thumb-img is-loaded" src={item.preview.dataUrl} alt="" />
            : <span className="designer-file-type">{ext}</span>}</div>
          <div className="designer-file-row__content">
            <div className="designer-file-row__fields" aria-hidden="true">
              <label>Nombre de referencia<input disabled tabIndex={-1} placeholder="Nombre de referencia" /></label>
              <label>Área de producción<select disabled tabIndex={-1}><option>Seleccionar área</option></select></label>
              <label>Responsable<select disabled tabIndex={-1}><option>Seleccionar responsable</option></select></label>
            </div>
            <small className="designer-file-upload-status" role={item.error ? "alert" : "status"}>{status}</small>
          </div>
          <div className="designer-file-actions">{item.error && <>
            <button type="button" className="designer-file-retry" onClick={() => addFiles([item])}>Reintentar</button>
            <button type="button" className="designer-file-dismiss" onClick={() => setUploading((current) => current.filter((entry) => entry.key !== item.key))}>Quitar</button>
          </>}</div>
          {!item.error && <span className="designer-file-row__progress" role="progressbar" aria-label={`Progreso de ${item.file.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined} />}
        </article>;
      })}
      {files.map((file) => {
        const row = getProductionFile(file), key = fileKey(file), value = valueFor(file), area = areas.find((item) => item.code === value.area);
        const touched = Boolean(drafts[key]);
        const invalidName = touched && !value.name.trim(), invalidArea = touched && (!value.area || !area);
        const responsibleOptions = producers.filter((item) => item.role === area?.role);
        const assignedOwner = areaAssignments.find((item) => item.production_area_code === value.area)?.assigned_to;
        const validAssignedOwner = responsibleOptions.find((item) => item.id === assignedOwner);
        const responsibleValue = validAssignedOwner?.id || value.responsible;
        const invalidResponsible = touched && (!responsibleValue || !responsibleOptions.some((item) => item.id === responsibleValue));
        return <article className={`designer-file-row${justLoaded.has(key) ? " is-just-loaded" : ""}`} key={key}>
          <button type="button" className="designer-file-preview-button" onClick={() => onReview?.({ url: file.url, name: file.name, centered: true })} aria-label={`Ver ${file.name}`}><DesignerFileThumb file={file} thumbnail={thumbs.get(file.orderFile?.id) || getCachedThumbnail(file.orderFile?.id)} onGenerated={handleGeneratedThumbnail} /></button>
          <div className="designer-file-row__content">
            <div className="designer-file-row__fields">
              <label>Nombre de referencia<input value={value.name} disabled={!editable} className={invalidName ? "is-invalid" : ""} placeholder="Nombre de referencia" onChange={(event) => update(file, "name", event.target.value)} onBlur={() => commit(file, valueFor(file))} /></label>
              <label>Área de producción<select value={value.area} disabled={!editable} className={invalidArea ? "is-invalid" : ""} onChange={(event) => update(file, "area", event.target.value)}><option value="">Seleccionar área</option>{areas.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}</select></label>
              {area && <label>{validAssignedOwner ? "Responsable asignado" : "Responsable"}<select value={responsibleValue || ""} disabled={!editable || Boolean(validAssignedOwner)} className={invalidResponsible ? "is-invalid" : ""} onChange={(event) => update(file, "responsible", event.target.value)}><option value="">Seleccionar responsable</option>{responsibleOptions.map((item) => <option key={item.id} value={item.id}>{item.name || item.email}</option>)}</select></label>}
            </div>
            <small className={errors[key] ? "designer-file-error" : ""} role={errors[key] ? "alert" : undefined}>{errors[key] || (saving[key] ? "Guardando…" : isDirty(file) && !isValid(file) ? "Cambios sin guardar · completa nombre, área y responsable" : isDirty(file) ? "Guardando…" : isValid(file) ? "Guardado" : "Completa nombre, área y responsable para guardar")}</small>
            {errors[key] && <button type="button" onClick={() => save(file, valueFor(file))}>Reintentar</button>}
            {!errors[key] && isDirty(file) && !isValid(file) && <button type="button" className="designer-file-discard" onClick={() => discardDraft(file)}>Descartar cambios</button>}
          </div>
          {editable && (!file.orderFile?.category || file.orderFile.category === "design") && <div className="designer-file-actions">
            <label className="designer-file-action" title="Reemplazar archivo"><Icons.Refresh /><input aria-label={`Reemplazar ${file.name}`} type="file" onChange={async (event) => {
              const replacement = event.target.files?.[0]; if (!replacement) return;
              const path = `orders/${orderId}/${buildStorageSafeFileName(replacement, "design-")}`;
              setSaving((current) => ({ ...current, [key]: true }));
              try {
                const [uploaded, replacementThumbnail] = await Promise.all([
                  uploadOrderAsset({ bucket: "order-docs", path, file: replacement, returnMetadata: true }),
                  createFileThumbnail(replacement),
                ]);
                if (replacementThumbnail && uploaded?.fileId) { addThumbnail(uploaded.fileId, replacementThumbnail); saveOrderThumbnail({ orderId, fileId: uploaded.fileId, thumbnail: replacementThumbnail }); }
                await rpc("designer_mutate_order_file", { p_order_id: orderId, p_action: "replace", p_file_id: row.id, p_order_file_id: uploaded.fileId, p_expected_url: file.url,
                  p_area_code: row.production_area_code || null, p_assigned_to: value.responsible || null, p_public_label: value.name || null });
                await refresh?.();
              } catch (error) { setErrors((current) => ({ ...current, [key]: error.message || "No se pudo reemplazar el archivo." })); }
              finally { setSaving((current) => { const next = { ...current }; delete next[key]; return next; }); event.target.value = ""; }
            }} /></label>
            <button type="button" className="designer-file-remove" aria-label={`Eliminar ${file.name}`} disabled={Boolean(saving[key])} onClick={() => removeFile(file)}><Icons.Trash /></button>
          </div>}
        </article>;
      })}
    </div>
    {editable && files.length > 0 && <FileUploadZone multiple doubleClickToSelect className="designer-file-drop-compact" dropScopeRef={editable ? sectionRef : undefined} onScopeDragChange={setDropActive} onFilesAccepted={addFiles}>{<span>Suelta o pega más archivos aquí · doble clic para elegir</span>}</FileUploadZone>}
  </section>;
}
