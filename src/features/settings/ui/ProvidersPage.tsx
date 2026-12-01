import type { RecentProject } from "../../projects/model/recents";
import { ProvidersAgentSection } from "./ProvidersAgentSection";
import { ProvidersDefaultSection } from "./ProvidersDefaultSection";
import { ProvidersPreferencesSections } from "./ProvidersPreferencesSections";
import { useProvidersPageState } from "./useProvidersPageState";

/**
 * Settings > Providers. The state hook owns scope, selection and persistence;
 * the sections render the default-agent cards, the runtime rows and the
 * account/idle preferences in page order.
 */
export function ProvidersPage({
  cwd,
  recents,
}: {
  cwd?: string;
  recents?: RecentProject[];
}) {
  const state = useProvidersPageState({ cwd, recents });

  return (
    <>
      <ProvidersDefaultSection state={state} />
      <ProvidersAgentSection state={state} />
      <ProvidersPreferencesSections
        idleAgentLimit={state.idleAgentLimit}
        onIdleAgentLimit={state.onIdleAgentLimit}
      />
    </>
  );
}
