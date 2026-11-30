import type { HarnessId } from "../../features/sessions/model/session";
import { renameHarnessProviderSession } from "../../integrations/harness";
import { logDebug } from "../../shared/lib/log";

/**
 * Mirror a sidebar rename onto the provider's own session, so the title also
 * changes outside KernelCode. Best effort: the local rename already succeeded
 * and a provider that is down must not undo or block it.
 */
export function renameProviderSessionQuietly(input: {
  sessionId: string;
  harness: HarnessId;
  cwd: string;
  providerSessionId?: string;
  title: string;
}): void {
  if (!input.providerSessionId) return;
  void renameHarnessProviderSession(input.harness, {
    sessionId: input.sessionId,
    providerSessionId: input.providerSessionId,
    cwd: input.cwd,
    title: input.title,
  }).catch((error) => {
    logDebug("provider session title", error);
  });
}
