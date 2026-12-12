let pdfjsPromise = null;

const loadPdfjs = () => {
  pdfjsPromise ||= Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]).then(([pdfjs, worker]) => {
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    return pdfjs;
  });
  return pdfjsPromise;
};

/**
 * Renders page 1 of a PDF onto a canvas `width` px wide.
 * `source` is either a URL string or an ArrayBuffer/Uint8Array (local file).
 */
export async function renderPdfFirstPage(source, width = 240) {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument(typeof source === "string" ? { url: source } : { data: source });
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: width / base.width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(viewport.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height));
    await page.render({ canvasContext: canvas.getContext("2d"), canvas, viewport }).promise;
    return canvas;
  } finally {
    task.destroy();
  }
}
