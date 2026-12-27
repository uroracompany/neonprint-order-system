import { useState } from "react";
import { uploadReceipt } from "../services/invoicesService";
import { addOrderRequest } from "../services/orderRequestsService";
import { validateImage } from "../utils/imageValidation";
import { getOrderActionError } from "../utils/orderStale";
import { useFileDraft } from "./useFileDraft";

const MAX_PHOTOS = 6;
const PHOTOS = {
  max: MAX_PHOTOS,
  tooMany: `Agrega hasta ${MAX_PHOTOS} fotos cada vez.`,
  check: async (file) => {
    const { isValid, error } = await validateImage(file);
    return isValid ? "" : error;
  },
};

/**
 * What is being written of a request, for RequestFields: the text and its `photos` (useFileDraft).
 * `save(orderId)` uploads them and saves it; it answers why it could not be saved, or "". Trying again only sends what is missing.
 */
export function useRequestDraft() {
  const [text, setText] = useState("");
  const photos = useFileDraft(PHOTOS);

  const save = async (orderId) => {
    const { fileIds, problem } = await photos.upload(async (file, onProgress) => {
      const { receipt, problem: failure } = await uploadReceipt(orderId, file, onProgress);
      return { fileId: receipt?.fileId, problem: failure };
    });
    if (problem) return problem;
    const { error } = await addOrderRequest(orderId, { text, fileIds });
    if (!error) return "";
    const failure = getOrderActionError(error, "No se pudo guardar lo que pidió el cliente.", "order-request");
    photos.setError(failure);
    return failure;
  };

  return { text, setText, photos, isEmpty: !text.trim() && !photos.files.length, save };
}
