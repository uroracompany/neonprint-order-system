import { useState } from "react";

/**
 * The files chosen in a window that uploads them when it is saved: [{ key, file, status, progress, fileId }], for DraftFiles.
 * - max: how many. check(file): why it cannot be used, or ""; it can be a promise.
 * - onPaste: for the field where it is written; what is pasted there, when it is a file, goes with the others.
 * - upload(send) uploads the ones that are missing; send(file, onProgress) answers { fileId } or { problem }. It answers { fileIds, problem }.
 */
export function useFileDraft({ max, check, tooMany }) {
  const [files, setFiles] = useState([]);
  const [error, setError] = useState("");
  const change = (key, values) => setFiles((current) => current.map((item) => (item.key === key ? { ...item, ...values } : item)));

  const add = async (chosen) => {
    const list = Array.from(chosen);
    const problems = await Promise.all(list.map(check));
    const valid = list.filter((_, index) => !problems[index]);
    setError(problems.find(Boolean) || (valid.length > max - files.length ? tooMany : ""));
    setFiles((current) => [...current, ...valid.map((file) => ({ key: crypto.randomUUID(), file, status: "queued", progress: null }))].slice(0, max));
  };

  const onPaste = (event) => {
    const pasted = event.clipboardData.files;
    if (!pasted.length) return;
    event.preventDefault();
    void add(pasted);
  };

  const upload = async (send) => {
    setError("");
    const fileIds = [];
    let problem = "";
    for (const { key, file, fileId } of files) {
      let id = fileId;
      if (!id) {
        change(key, { status: "uploading", progress: null });
        const answer = await send(file, (progress) => change(key, { progress }));
        id = answer.fileId;
        if (!id) problem = answer.problem;
        change(key, id ? { status: "done", fileId: id } : { status: "failed" });
      }
      fileIds.push(id);
    }
    setError(problem);
    return { fileIds, problem };
  };

  return { files, max, add, remove: (key) => setFiles((current) => current.filter((item) => item.key !== key)), onPaste, upload, error, setError };
}
