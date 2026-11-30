import { loadLocale, t as translate } from "../../../shared/lib/locale";
import { resolveOpenCodeBinary } from "../../../integrations/harness/core/child";
import { inspectOpenCodeService } from "../../../integrations/harness/providers/opencode/opencodeService";
import { harnessHttp } from "../../../integrations/harness/core/child";
import {
  asRecord,
  errorRateLimits,
  parseServiceUsageLimits,
  unavailableRateLimits,
  type ProviderRateLimits,
} from "./rateLimits";

const trNow = (
  key: Parameters<typeof translate>[1],
  vars?: Record<string, string | number>,
) => translate(loadLocale(), key, vars);

/**
 * Fetch OpenCode Go 5h / weekly / monthly usage from the local OpenCode
 * service (`GET /api/experimental/usage/limits`). The service owns the
 * credential, so the app reads no config file and no secret; a `data: null`
 * response means the workspace this location is bound to has no Go
 * subscription. Returns `unavailable`, never throws, when there is nothing
 * to show.
 */
export async function fetchOpencodeGoRateLimits(): Promise<ProviderRateLimits> {
  let url: string | undefined;
  try {
    const { path } = await resolveOpenCodeBinary();
    const service = await inspectOpenCodeService(path);
    if (service.running) url = service.url;
  } catch {
    url = undefined;
  }
  if (!url) {
    return unavailableRateLimits(
      "opencode",
      trNow("providers.usage.error_not_connected"),
      true,
    );
  }
  let response: { status: number; body: string };
  try {
    response = await harnessHttp({
      url: `${url}/api/experimental/usage/limits`,
      method: "GET",
      opencodeAuth: true,
      timeoutMs: 8_000,
    });
  } catch (error) {
    return errorRateLimits(
      "opencode",
      error instanceof Error
        ? error.message
        : trNow("providers.usage.error_unavailable"),
    );
  }
  if (response.status !== 200) {
    if (response.status === 401 || response.status === 403) {
      return unavailableRateLimits(
        "opencode",
        trNow("providers.usage.error_not_connected"),
        true,
      );
    }
    return errorRateLimits(
      "opencode",
      trNow("providers.usage.error_unavailable"),
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(response.body);
  } catch {
    return errorRateLimits(
      "opencode",
      trNow("providers.usage.error_not_json"),
    );
  }
  // The service can answer with a JSON scalar; read it as unknown and narrow
  // instead of assuming it is an object with a `data` property. Only an object
  // with `data: null` means "no subscription"; any other shape is unexpected.
  const root = asRecord(parsed);
  if (!root) {
    return errorRateLimits(
      "opencode",
      trNow("providers.usage.error_unexpected"),
    );
  }
  const data = asRecord(root.data);
  const go = data ? asRecord(data.go) : null;
  if (!data || !go) {
    // `data: null`: not signed in to a Console workspace. `go` missing: a
    // Console workspace without a Go allowance. Neither is an error; the
    // chip stays hidden.
    return unavailableRateLimits(
      "opencode",
      trNow("providers.usage.error_no_subscription"),
    );
  }
  const limits = parseServiceUsageLimits(data);
  if (!limits.session && !limits.weekly && !limits.monthly) {
    return errorRateLimits(
      "opencode",
      trNow("providers.usage.error_unexpected"),
    );
  }
  return limits;
}
