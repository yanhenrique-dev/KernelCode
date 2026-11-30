import { bindOpenCodeService, execChild } from "../../core/child";
import { harnessMessage } from "../../core/messages";
import { OpenCodeClient } from "./opencodeClient";
import { assertSupportedOpenCodeVersion } from "./opencodeProtocol";
import { logDebug } from "../../../../shared/lib/log";

export type OpenCodeV2Service = {
  url: string;
  /** Version the running server reports through `GET /api/info`. */
  version?: string;
};

/** How the running server answered the health probe. */
export type OpenCodeServiceProbe =
  | { kind: "healthy"; version: string }
  /** The route is missing (older server), so the CLI gate stays in charge. */
  | { kind: "no-endpoint" }
  /** The service accepted the connection but did not answer `/api/info`. */
  | { kind: "unreachable" };

export type OpenCodeServiceStatus = {
  running: boolean;
  url?: string;
  version?: string;
  health: "healthy" | "unreachable" | "unknown";
};

/** Start failures that mean the configured port already has an owner. */
const PORT_BUSY_PATTERN =
  /EADDRINUSE|address already in use|port\s+\d+.*(?:already\s+)?in use|bind.*(?:failed|in use)/i;

export function parseOpenCodeServiceUrl(output: string): string | null {
  for (const line of output.split("\n")) {
    const match = line
      .trim()
      .match(/^(https?:\/\/(?:127\.0\.0\.1|localhost):\d+)\/?$/i);
    if (match?.[1]) return match[1];
  }
  return null;
}

export async function resolveOpenCodeV2ServiceUrl(
  path: string,
  cwd: string,
): Promise<string> {
  const status = await execChild(
    path,
    ["service", "status"],
    cwd,
    "opencode",
  ).catch(() => "");
  const existing = parseOpenCodeServiceUrl(status);
  if (existing) return existing;

  const started = await execChild(
    path,
    ["service", "start"],
    cwd,
    "opencode",
  ).catch((error: unknown) => {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      PORT_BUSY_PATTERN.test(detail)
        ? harnessMessage("harness.opencode.service_port_busy", { detail })
        : harnessMessage("harness.opencode.service_start_failed", { detail }),
    );
  });
  const fromStart = parseOpenCodeServiceUrl(started);
  if (fromStart) return fromStart;

  const refreshed = await execChild(
    path,
    ["service", "status"],
    cwd,
    "opencode",
  );
  const url = parseOpenCodeServiceUrl(refreshed);
  if (url) return url;
  throw new Error(harnessMessage("harness.opencode.no_service_url"));
}

/**
 * Several provider reads (catalog, commands, session reconcile, text prompts)
 * ask for the same service at once. Share one resolution while it is in flight
 * so a cold service is started and probed once, not once per reader. Completed
 * resolutions are not cached: a later caller still re-probes and can recover
 * from a service that died in between.
 */
const serviceResolutions = new Map<string, Promise<OpenCodeV2Service>>();

export function resolveOpenCodeV2Service(
  path: string,
  cwd: string,
): Promise<OpenCodeV2Service> {
  const key = `${path}\0${cwd}`;
  const pending = serviceResolutions.get(key);
  if (pending) return pending;
  const resolution = resolveService(path, cwd).finally(() => {
    if (serviceResolutions.get(key) === resolution) {
      serviceResolutions.delete(key);
    }
  });
  serviceResolutions.set(key, resolution);
  return resolution;
}

async function resolveService(
  path: string,
  cwd: string,
): Promise<OpenCodeV2Service> {
  const url = await resolveOpenCodeV2ServiceUrl(path, cwd);
  const first = await bindAndProbe(path, cwd, url);
  if (first.kind !== "unreachable") return serviceResult(url, first);

  // A service that is running but does not answer `/api/info` is stuck. The
  // CLI can usually revive it, and doing that once is cheaper than making the
  // user open a terminal. A second failure is reported, never retried.
  await restartOpenCodeService(path, cwd);
  const restartedUrl = await resolveOpenCodeV2ServiceUrl(path, cwd);
  const second = await bindAndProbe(path, cwd, restartedUrl);
  if (second.kind === "unreachable") {
    throw new Error(harnessMessage("harness.opencode.service_unhealthy"));
  }
  return serviceResult(restartedUrl, second);
}

/**
 * Ask a service that is already running for its url, without starting one.
 * Startup reconciliation calls this so a cold machine never spawns services
 * just to validate restored bindings.
 */
export async function existingOpenCodeService(
  path: string,
  cwd: string,
): Promise<OpenCodeV2Service | null> {
  const status = await execChild(
    path,
    ["service", "status"],
    cwd,
    "opencode",
  ).catch(() => "");
  const url = parseOpenCodeServiceUrl(status);
  if (!url) return null;
  await bindOpenCodeService({ url, binaryPath: path, cwd }).catch(() => null);
  const version = await probeOpenCodeServiceVersion(url).catch(() => undefined);
  return { url, ...(version ? { version } : {}) };
}

/**
 * State of the background service for the provider settings, without starting
 * it. A missing credential or an unreachable server is reported as status,
 * never thrown: this probe must not break the settings page.
 */
export async function inspectOpenCodeService(
  path: string,
  cwd?: string,
): Promise<OpenCodeServiceStatus> {
  const status = await execChild(
    path,
    ["service", "status"],
    cwd,
    "opencode",
  ).catch(() => "");
  const url = parseOpenCodeServiceUrl(status);
  if (!url) return { running: false, health: "unknown" };
  await bindOpenCodeService({ url, binaryPath: path, cwd }).catch(
    () => null,
  );
  const probe = await probeService(url).catch(() => null);
  if (!probe) return { running: true, url, health: "unknown" };
  if (probe.kind === "healthy") {
    return { running: true, url, version: probe.version, health: "healthy" };
  }
  return {
    running: true,
    url,
    health: probe.kind === "unreachable" ? "unreachable" : "unknown",
  };
}

/**
 * Ask the running server for its own version. A service that answers is held
 * to the same floor as the CLI; a service too old to expose the endpoint
 * stays on the CLI `--version` gate instead of failing the connection.
 */
export async function probeOpenCodeServiceVersion(
  url: string,
): Promise<string | undefined> {
  const probe = await probeService(url);
  return probe.kind === "healthy" ? probe.version : undefined;
}

async function bindAndProbe(
  path: string,
  cwd: string,
  url: string,
): Promise<OpenCodeServiceProbe> {
  await bindServiceCredential(path, cwd, url);
  return probeService(url);
}

async function bindServiceCredential(
  path: string,
  cwd: string,
  url: string,
): Promise<void> {
  // The credential stays in Rust: the renderer only learns that the service
  // is bound and then flags its HTTP/SSE calls with `opencodeAuth`.
  await bindOpenCodeService({ url, binaryPath: path, cwd }).catch(
    (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("harness.opencode.no_service_password")) {
        throw new Error(harnessMessage("harness.opencode.no_service_password"));
      }
      throw error;
    },
  );
}

async function probeService(url: string): Promise<OpenCodeServiceProbe> {
  let info: { version: string; pid: number } | undefined;
  try {
    info = await new OpenCodeClient(url, "").getInfo();
  } catch (error: unknown) {
    // No answer is the stuck case; a 404 is handled by `getInfo` itself.
    logDebug("OpenCode service health probe failed", error);
    return { kind: "unreachable" };
  }
  if (!info) return { kind: "no-endpoint" };
  assertSupportedOpenCodeVersion(info.version);
  return { kind: "healthy", version: info.version };
}

export async function restartOpenCodeService(
  path: string,
  cwd: string,
): Promise<void> {
  try {
    await execChild(path, ["service", "restart"], cwd, "opencode");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      harnessMessage("harness.opencode.service_restart_failed", { detail }),
      { cause: error },
    );
  }
}

function serviceResult(
  url: string,
  probe: OpenCodeServiceProbe,
): OpenCodeV2Service {
  if (probe.kind !== "healthy") return { url };
  return { url, version: probe.version };
}
