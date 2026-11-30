import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { defaultDataDir } from "./hostDataDir";

function fixture(name: string, dirs: string[], files: string[] = []): string {
  const home = mkdtempSync(join(tmpdir(), name));
  for (const dir of dirs) mkdirSync(join(home, dir), { recursive: true });
  for (const file of files) writeFileSync(join(home, file), "data");
  return home;
}

it("prefers an initialized new host base directory", () => {
  const home = fixture("host-data-dir-new-", [".kernelcode-host"], [
    ".kernelcode-host/host.db",
  ]);
  try {
    expect(defaultDataDir(home)).toBe(join(home, ".kernelcode-host"));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

it("uses an installed new launcher as an initialized directory", () => {
  const home = fixture("host-data-dir-bin-", [".kernelcode-host/bin"], [
    ".kernelcode-host/bin/kernelcode-host",
  ]);
  try {
    expect(defaultDataDir(home)).toBe(join(home, ".kernelcode-host"));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

it("defaults to the new directory when nothing exists", () => {
  const home = mkdtempSync(join(tmpdir(), "host-data-dir-fresh-"));
  try {
    expect(defaultDataDir(home)).toBe(join(home, ".kernelcode-host"));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
