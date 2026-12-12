import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mapWithConcurrency } from "../utils/async";

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

describe("mapWithConcurrency", () => {
  it("limits in-flight work and returns results in input order", async () => {
    const gates = [deferred(), deferred(), deferred(), deferred()];
    let active = 0;
    let maxActive = 0;
    const result = mapWithConcurrency(["a", "b", "c", "d"], 2, async (item, index) => {
      active += 1;
      maxActive = Math.max(active, maxActive);
      await gates[index].promise;
      active -= 1;
      return item.toUpperCase();
    });

    await Promise.resolve();
    expect(maxActive).toBe(2);
    gates[1].resolve();
    await Promise.resolve();
    gates[0].resolve();
    await Promise.resolve();
    gates[2].resolve();
    await Promise.resolve();
    gates[3].resolve();
    await expect(result).resolves.toEqual(["A", "B", "C", "D"]);
    expect(maxActive).toBe(2);
  });

  it("stops scheduling after failure and waits for active work to settle", async () => {
    const first = deferred();
    const second = deferred();
    const calls = [];
    const failure = new Error("upload failed");
    const result = mapWithConcurrency([0, 1, 2], 2, async (item) => {
      calls.push(item);
      if (item === 0) await first.promise;
      if (item === 1) await second.promise;
      return item;
    });

    await Promise.resolve();
    second.reject(failure);
    await Promise.resolve();
    let settled = false;
    result.catch(() => { settled = true; });
    await Promise.resolve();
    expect(settled).toBe(false);
    first.resolve();
    await expect(result).rejects.toBe(failure);
    expect(calls).toEqual([0, 1]);
  });

  it("uploads immediately, shows progress, then commits the canonical file through the details modal", () => {
    const source = readFileSync("src/components/designer/DesignerOrderFiles.jsx", "utf8");
    const stageUpload = source.indexOf("uploadOrderAsset({");
    const awaitUpload = source.indexOf("await stage(task)");
    const mutation = source.indexOf('supabase.rpc("designer_mutate_order_file"');

    expect(source).toContain("for (const job of jobs) void stage(job)");
    expect(source).toContain("onProgress: (progress) => update({ status: \"uploading\", progress })");
    expect(source).toContain("uploadOrderAsset({");
    expect(awaitUpload).toBeGreaterThan(stageUpload);
    expect(mutation).toBeGreaterThan(awaitUpload);
    expect(source).toContain("<progress aria-label=\"Progreso de subida\"");
    expect(source).toContain("<ProductionFileDetailsModal");
    expect(source).toContain("onSave={(details) => mutate(current, details)}");
    expect(source).toContain("p_public_label: details.publicLabel ?? null");
    expect(source).toContain('title: "Eliminar archivo"');
    expect(source).toContain("buttonLabel=\"Reemplazar\"");
  });
});
