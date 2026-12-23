import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import { describe, expect, it } from "vitest";

// Vite resolves "./file" without an extension; Node, which runs the Vercel Functions, does not. Vitest cannot see the
// difference, so every function is imported by a plain Node process.
describe("Vercel Functions load in plain Node", () => {
  it("resolves every import of api/", () => {
    const files = readdirSync(resolve("api"), { recursive: true }).filter((file) => file.endsWith(".js"));
    const script = `await Promise.all(${JSON.stringify(files)}.map((file) => import("./api/" + file.replaceAll("\\\\", "/")))); process.exit(0);`;
    expect(files.length).toBeGreaterThan(0);
    expect(() => execFileSync(process.execPath, ["--input-type=module", "-e", script], { cwd: process.cwd(), stdio: "pipe" })).not.toThrow();
  }, 30_000);
});
