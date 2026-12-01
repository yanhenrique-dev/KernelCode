import { invokeChild } from "./childBackend";
import { ownedSse, unwatchSse } from "./childEvents";

export function harnessHttp(input: {
  url: string;
  method: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  /** Let Rust attach the bound OpenCode service credential. */
  opencodeAuth?: boolean;
}): Promise<{ status: number; body: string }> {
  return invokeChild("harness_http", input);
}

export function openHarnessSse(
  sessionId: string,
  url: string,
  headers?: Record<string, string>,
  opencodeAuth?: boolean,
): Promise<void> {
  ownedSse.add(sessionId);
  return invokeChild("harness_sse_open", {
    sessionId,
    url,
    headers,
    opencodeAuth,
  });
}

/**
 * Hand the OpenCode service credential to Rust, keyed by the service origin.
 * The renderer never receives the secret; `harnessHttp` and `openHarnessSse`
 * attach it when called with `opencodeAuth`.
 */
export function bindOpenCodeService(input: {
  url: string;
  binaryPath: string;
  cwd?: string;
}): Promise<void> {
  return invokeChild("harness_bind_opencode_service", input);
}

export function closeHarnessSse(sessionId: string): Promise<void> {
  unwatchSse(sessionId);
  return invokeChild("harness_sse_close", { sessionId });
}
