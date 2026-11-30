import { expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { acquireHostOwner, looksLikeHostServer } from "./owner";

it("rejects simultaneous owners and recovers a stale modern PID lock", async () => {
  const directory = mkdtempSync(join(tmpdir(), "kernelcode-owner-"));
  let release: (() => void) | undefined;
  try {
    release = await acquireHostOwner(directory);
    await expect(acquireHostOwner(directory)).rejects.toThrow("already owns");
    release();
    release = undefined;
    writeFileSync(
      join(directory, "owner.lock"),
      JSON.stringify({ version: 2, pid: process.pid }),
    );
    release = await acquireHostOwner(directory);
  } finally {
    release?.();
    rmSync(directory, { recursive: true, force: true });
  }
});

it("recognizes a live host", () => {
  for (const command of [
    "/usr/bin/node /home/me/.local/share/kernelcode-host/1.2.3/host.mjs serve --data-dir /home/me/.kernelcode-host",
    "/home/me/.kernelcode-host/bin/kernelcode-host serve --port 3774",
    "/usr/bin/node /opt/kernelcode/kernelcode-host.mjs serve",
    "kernelcode-host serve",
  ]) {
    expect(looksLikeHostServer(command)).toBe(true);
  }
  for (const command of [
    "/usr/bin/bash -lc sleep 60",
    "/usr/bin/node /home/me/scripts/build.mjs",
    "serve",
  ]) {
    expect(looksLikeHostServer(command)).toBe(false);
  }
});
