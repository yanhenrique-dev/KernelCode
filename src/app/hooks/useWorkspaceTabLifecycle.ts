import { useLocale } from "../../shared/lib/locale";
import { useWorkspaceTabLifecycleClear } from "./useWorkspaceTabLifecycleClear";
import { useWorkspaceTabLifecycleCloseAll } from "./useWorkspaceTabLifecycleCloseAll";
import type { WorkspaceTabLifecycleOptions } from "./useWorkspaceTabLifecycleOptions";
import { useWorkspaceTabLifecyclePane } from "./useWorkspaceTabLifecyclePane";
import { useWorkspaceTabLifecycleSeed } from "./useWorkspaceTabLifecycleSeed";

export type { WorkspaceTabLifecycleOptions } from "./useWorkspaceTabLifecycleOptions";

/**
 * Clearing a tab back to a blank session, closing every tab, and closing the
 * focused pane or a title-bar tab. These all sit on top of the single-tab and
 * file close hooks, so they compose the primitives instead of re-planning a
 * close themselves.
 */
export function useWorkspaceTabLifecycle(
  options: WorkspaceTabLifecycleOptions,
) {
  const { t } = useLocale();
  const seedSession = useWorkspaceTabLifecycleSeed(options.sessionsRef);
  const { onClearTabSession } = useWorkspaceTabLifecycleClear(options, t);
  const { onCloseEveryTab, onCloseAllTabs } =
    useWorkspaceTabLifecycleCloseAll(
      options,
      t,
      seedSession,
      onClearTabSession,
    );
  const { onClosePane, onCloseTitleTab } = useWorkspaceTabLifecyclePane(
    options,
    onClearTabSession,
  );

  return {
    onClearTabSession,
    onCloseEveryTab,
    onCloseAllTabs,
    onClosePane,
    onCloseTitleTab,
  };
}
