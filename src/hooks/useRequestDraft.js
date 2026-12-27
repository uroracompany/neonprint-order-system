import { useState } from "react";
import { uploadReceipt } from "../services/invoicesService";
import { addOrderRequest } from "../services/orderRequestsService";
import { validateImage } from "../utils/imageValidation";
import { getOrderActionError } from "../utils/orderStale";

export const MAX_REQUEST_PHOTOS = 6;

/**
 * What is being written of a request, for RequestFields: the text and its photos, [{ key, file, status, progress, fileId }].
 * `save(orderId)` uploads them and saves it; it answers why it could not be saved, or "". Trying again only sends what is missing.
 */
export function useRequestDraft() {
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState([]);
  const [error, setError] = useState("");
  const change = (key, values) => setPhotos((current) => current.map((photo) => (photo.key === key ? { ...photo, ...values } : photo)));

  const addPhotos = async (files) => {
    const list = Array.from(files);
    const checks = await Promise.all(list.map(validateImage));
    const valid = list.filter((_, index) => checks[index].isValid);
    const room = MAX_REQUEST_PHOTOS - photos.length;
    setError(checks.find((check) => !check.isValid)?.error || (valid.length > room ? `Agrega hasta ${MAX_REQUEST_PHOTOS} fotos cada vez.` : ""));
    setPhotos((current) => [...current, ...valid.map((file) => ({ key: crypto.randomUUID(), file, status: "queued", progress: null }))].slice(0, MAX_REQUEST_PHOTOS));
  };

  const save = async (orderId) => {
    setError("");
    const fileIds = [];
    let problem = "";
    for (const { key, file, fileId } of photos) {
      let id = fileId;
      if (!id) {
        change(key, { status: "uploading", progress: null });
        const { receipt, problem: failure } = await uploadReceipt(orderId, file, (progress) => change(key, { progress }));
        id = receipt?.fileId;
        if (!id) problem = failure;
        change(key, id ? { status: "done", fileId: id } : { status: "failed" });
      }
      fileIds.push(id);
    }
    if (!problem) {
      const { error: saveError } = await addOrderRequest(orderId, { text, fileIds });
      if (saveError) problem = getOrderActionError(saveError, "No se pudo guardar lo que pidió el cliente.", "order-request");
    }
    setError(problem);
    return problem;
  };

  return {
    text,
    setText,
    photos,
    addPhotos,
    removePhoto: (key) => setPhotos((current) => current.filter((photo) => photo.key !== key)),
    error,
    isEmpty: !text.trim() && !photos.length,
    save,
  };
}
