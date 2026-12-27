// The files of an order, as its designer uploads, prepares and replaces them. Each function throws the original error.
import { supabase } from "../../supabaseClient";
import { buildStorageSafeFileName, uploadOrderAsset } from "../utils/uploadOrderAsset";

const call = async (name, args) => {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
};

// Uploads one file to the storage of the order; answers with its record ({ fileId, ... }).
export async function uploadDesignFile(orderId, file, onProgress) {
  const uploaded = await uploadOrderAsset({
    bucket: "order-docs",
    path: `orders/${orderId}/${buildStorageSafeFileName(file, "design-")}`,
    file,
    returnMetadata: true,
    onProgress,
  });
  if (!uploaded?.fileId) throw new Error("La carga terminó, pero no se pudo registrar el archivo.");
  return uploaded;
}

// `row`: the production file with its url. `settings`: { name, area, type, responsible }.
export const configureDesignFile = (orderId, row, settings) => call("designer_configure_order_file", {
  p_order_id: orderId,
  p_file_id: row.id,
  p_expected_url: row.url,
  p_public_label: settings.name.trim() || null,
  p_area_code: settings.area || null,
  p_assigned_to: settings.responsible || null,
  p_print_type: settings.type || null,
});

const findDesignFile = async (orderId, fileId) => {
  const { data, error } = await supabase
    .from("order_production_files")
    .select("id,url")
    .eq("order_id", orderId)
    .eq("order_file_id", fileId)
    .maybeSingle();
  if (error) throw error;
  return data;
};

// Adds an uploaded file to the order. It enters without a name, so that the designer writes the one the client will see.
// `isRetry`: the first try may have added it, and what the designer already wrote in it stays.
export async function attachDesignFile(orderId, fileId, { isRetry = false } = {}) {
  if (isRetry && await findDesignFile(orderId, fileId)) return;
  await call("designer_mutate_order_file", {
    p_order_id: orderId,
    p_action: "add",
    p_file_id: null,
    p_order_file_id: fileId,
    p_expected_url: null,
    p_area_code: null,
    p_assigned_to: null,
    p_public_label: "",
  });
  const row = await findDesignFile(orderId, fileId);
  if (!row) throw new Error("El archivo se subió, pero la orden no lo recibió. Inténtalo otra vez.");
  await configureDesignFile(orderId, row, { name: "", area: "", type: "", responsible: "" });
}

export const replaceDesignFile = (orderId, row, fileId, settings) => call("designer_mutate_order_file", {
  p_order_id: orderId,
  p_action: "replace",
  p_file_id: row.id,
  p_order_file_id: fileId,
  p_expected_url: row.url,
  p_area_code: row.production_area_code || null,
  p_assigned_to: settings.responsible || null,
  p_public_label: settings.name || null,
});

// When Producción returned a file that does not have to change.
export const answerFileProblem = (row, answer) => call("answer_production_file_problem", { p_file_id: row.id, p_answer: answer });

// A file that was uploaded but never became part of the order is discarded by its storage record.
export const removeDesignFile = (orderId, { url, productionFile, orderFile }) => (
  productionFile
    ? call("designer_mutate_order_file", {
      p_order_id: orderId,
      p_action: "remove",
      p_file_id: productionFile.id,
      p_order_file_id: productionFile.order_file_id || null,
      p_expected_url: url,
      p_area_code: null,
      p_assigned_to: null,
      p_public_label: null,
    })
    : call("designer_remove_unattached_order_file", { p_order_id: orderId, p_order_file_id: orderFile.id })
);
