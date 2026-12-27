import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const read = (path) => readFileSync(path, "utf8");

const listSourceFiles = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  if (statSync(path).isDirectory()) return name === "__tests__" ? [] : listSourceFiles(path);
  return /\.(jsx?|css)$/.test(name) ? [path] : [];
});

describe("Day 6 regression contracts", () => {
  it("ships no broken characters (U+FFFD) in application code", () => {
    // Caja showed "Autorizada para enviar a Producci�n" and a "�" counter: bytes lost in an old edit.
    const broken = listSourceFiles("src").filter((path) => read(path).includes("�"));
    expect(broken).toEqual([]);
  });
});
