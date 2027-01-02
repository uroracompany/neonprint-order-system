import { useCallback, useMemo } from "react";
import {
  answerFileProblem,
  attachDesignFile,
  configureDesignFile,
  removeDesignFile,
  replaceDesignFile,
  uploadDesignFile,
} from "../services/designerFilesService";
import { getDesignerFileRecords, getProblemFiles } from "../utils/designerOrderFiles";
import {
  areSameSettings,
  changeSettings,
  getAreaSuggestion,
  getMissingSettings,
  getSavedSettings,
  suggestFileName,
} from "../utils/designerFileSettings";
import { createFileThumbnail } from "../utils/fileThumbnail";
import { shortenFileName } from "../utils/fileValidation";
import { getOrderActionError } from "../utils/orderStale";
import { useKeptState } from "./useKeptState";
import { useOrderThumbnails } from "./useOrderThumbnails";
import { useProductionTeam } from "./useProductionTeam";

const NONE = {};
const NO_UPLOADS = [];
let uploadCount = 0;

const without = (values, key) => {
  const next = { ...values };
  delete next[key];
  return Object.keys(next).length ? next : NONE;
};
const getMessage = (error, fallback) => getOrderActionError(error, fallback, "designer-files");

/**
 * The files of the open order: what each one still needs, the uploads in progress and what can be done with them. A file
 * is saved by itself as soon as it has its name, area and person responsible. What is half done waits, and the uploads go on,
 * if the person leaves the order.
 * - refresh(orderId): reads the order again. onUploadFailed(message): a file could not be uploaded.
 */
export function useDesignerFiles({ order, editable, refresh, onUploadFailed }) {
  const orderId = order.id;
  const assignments = order.order_production_assignments;
  const { team, reload: reloadTeam } = useProductionTeam(order.designer_id);
  const { getThumbnail, addThumbnail } = useOrderThumbnails(orderId, { canSave: editable });
  const [drafts, setDrafts] = useKeptState(`${orderId}/file-drafts`, NONE);
  const [saving, setSaving] = useKeptState(`${orderId}/file-saving`, NONE);
  const [errors, setErrors] = useKeptState(`${orderId}/file-errors`, NONE);
  const [allUploads, setUploads] = useKeptState(`${orderId}/file-uploads`, NO_UPLOADS);

  const records = useMemo(() => getDesignerFileRecords(order), [order]);
  // One whose answer never came is in the order all the same: it did not fail.
  const uploads = allUploads.filter((upload) => !(upload.status === "failed" && records.some((file) => file.productionFile?.order_file_id === upload.fileId)));
  const items = records.map((file) => {
    const key = file.productionFile?.id || file.url;
    const saved = getSavedSettings(file.productionFile, team, assignments);
    const settings = drafts[key] || saved;
    const category = file.orderFile?.category;
    const isDirty = Boolean(drafts[key]) && !areSameSettings(drafts[key], saved);
    const failed = errors[key];
    return {
      key,
      file,
      saved,
      settings,
      missing: team.status === "ready" ? getMissingSettings(settings, team) : [],
      isDirty,
      isSaving: Boolean(saving[key]),
      // What Producción said that is wrong with it.
      problem: file.productionFile?.problem || "",
      problemFiles: getProblemFiles(order, file.productionFile),
      // What could not be saved, and is saved now, is no longer an error.
      error: failed && (isDirty || !failed.isSave) ? failed.text : "",
      canEdit: editable && Boolean(file.productionFile) && team.status === "ready",
      // The files that Producción added are not the designer's.
      canChange: editable && (!category || category === "design"),
    };
  });

  // Runs one change of a file; its row says that it is saving, and why if it fails.
  const run = async (key, change, failure, { isSave = false } = {}) => {
    setSaving((current) => ({ ...current, [key]: true }));
    setErrors((current) => without(current, key));
    try {
      await change();
      await refresh(orderId);
      return true;
    } catch (error) {
      // Someone changed it first, or the server did it and its answer never came.
      void refresh(orderId);
      setErrors((current) => ({ ...current, [key]: { text: getMessage(error, failure), isSave } }));
      return false;
    } finally {
      setSaving((current) => without(current, key));
    }
  };

  const save = async (item, settings) => {
    const row = { ...item.file.productionFile, url: item.file.url };
    const saved = await run(item.key, () => configureDesignFile(orderId, row, settings), "No se pudo guardar. Inténtalo otra vez.", { isSave: true });
    // What was written meanwhile stays.
    if (saved) setDrafts((current) => (current[item.key] === settings ? without(current, item.key) : current));
    return saved;
  };

  const commit = (item, settings = item.settings) => {
    if (!getMissingSettings(settings, team).length && !areSameSettings(settings, item.saved)) void save(item, settings);
  };

  const change = (item, field, value) => {
    const settings = changeSettings(item.settings, field, value, team, assignments);
    setDrafts((current) => ({ ...current, [item.key]: settings }));
    // The name is saved when the person leaves the field.
    if (field !== "name") commit(item, settings);
  };

  const discard = (item) => {
    setDrafts((current) => without(current, item.key));
    setErrors((current) => without(current, item.key));
  };

  const patchUpload = (key, patch) => {
    setUploads((current) => current.map((upload) => (upload.key === key ? { ...upload, ...patch } : upload)));
  };

  // A retry continues where the upload stopped: a file that is already in the storage is not sent again.
  const upload = async ({ key, file, fileId: uploadedId, thumbnail }) => {
    let fileId = uploadedId;
    patchUpload(key, { status: "uploading", error: "" });
    try {
      if (!fileId) {
        ({ fileId } = await uploadDesignFile(orderId, file, (progress) => patchUpload(key, { progress })));
        patchUpload(key, { fileId });
      }
      await attachDesignFile(orderId, fileId, { isRetry: Boolean(uploadedId) });
      addThumbnail(fileId, await thumbnail);
      patchUpload(key, { status: "done" });
      // The next file does not wait for the order to be read again.
      void Promise.resolve(refresh(orderId)).finally(() => dismiss(key));
    } catch (error) {
      if (fileId) void refresh(orderId);
      const message = getMessage(error, "No se pudo subir el archivo.");
      patchUpload(key, { status: "failed", progress: null, error: message });
      onUploadFailed?.(`${shortenFileName(file.name)}: ${message}`);
    }
  };

  const add = async (files) => {
    const jobs = [...files].map((file) => {
      uploadCount += 1;
      const key = `upload-${uploadCount}`;
      // Drawn from the local file, so the row shows it while it uploads.
      const thumbnail = createFileThumbnail(file).catch(() => null);
      void thumbnail.then((preview) => patchUpload(key, { preview }));
      return { key, file, thumbnail, status: "queued", progress: null, error: "" };
    });
    setUploads((current) => [...current, ...jobs]);
    for (const job of jobs) await upload(job);
  };

  const dismiss = (key) => setUploads((current) => current.filter((item) => item.key !== key));

  const replace = (item, file) => run(item.key, async () => {
    const [{ fileId }, thumbnail] = await Promise.all([uploadDesignFile(orderId, file), createFileThumbnail(file).catch(() => null)]);
    addThumbnail(fileId, thumbnail);
    await replaceDesignFile(orderId, { ...item.file.productionFile, url: item.file.url }, fileId, item.settings);
  }, "No se pudo reemplazar el archivo.");

  const answer = (item, text) => run(item.key, () => answerFileProblem(item.file.productionFile, text), "No se pudo responder a Producción.");

  const remove = (item) => run(item.key, () => removeDesignFile(orderId, item.file), "No se pudo quitar el archivo.");

  const suggestion = editable && team.status === "ready" ? getAreaSuggestion(items, team) : null;
  const applySuggestion = async () => {
    for (const item of suggestion.pending) {
      const settings = { ...item.settings, ...suggestion.settings, name: item.settings.name.trim() || suggestFileName(item.file.name) };
      setDrafts((current) => ({ ...current, [item.key]: settings }));
      await save(item, settings);
    }
  };

  const addGeneratedThumbnail = useCallback((file, thumbnail) => addThumbnail(file.orderFile?.id, thumbnail), [addThumbnail]);

  const isUploading = uploads.some((item) => item.status !== "failed");
  return {
    items,
    team,
    reloadTeam,
    uploads,
    suggestion,
    isUploading,
    isBusy: isUploading || items.some((item) => item.isSaving),
    hasUnsaved: items.some((item) => item.isDirty),
    savingKeys: saving,
    getThumbnail,
    addGeneratedThumbnail,
    add,
    retry: upload,
    dismiss,
    change,
    commit,
    discard,
    replace,
    answer,
    remove,
    applySuggestion,
  };
}
