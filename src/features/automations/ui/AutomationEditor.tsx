import { useId, useState, type FormEvent } from "react";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import type { RecentProject } from "../../projects/model/recents";
import { looksLikeProject } from "../../projects/model/recents";
import {
  applyTriggers,
  type AutomationDraft,
  type AutomationRun,
  type AutomationTriggerKind,
} from "../model/automations";
import { AutomationEditorHeader } from "./AutomationEditorHeader";
import { AutomationEditorSettings } from "./AutomationEditorSettings";
import { AutomationRunHistory } from "./AutomationRunHistory";
import { useAutomationTriggerPicker } from "./useAutomationTriggerPicker";
import {
  useAutomationControlsBeside,
  useAutomationProviderConnections,
  useAutomationSessionFolderOptions,
} from "./useAutomationEditorSupport";

export function AutomationEditor({
  draft,
  recents,
  runs,
  saving,
  running,
  dirty,
  onChange,
  onClose,
  onSubmit,
  onRun,
  onDelete,
  onOpenSession,
}: {
  draft: AutomationDraft;
  recents: RecentProject[];
  runs: AutomationRun[];
  saving: boolean;
  running: boolean;
  dirty: boolean;
  onChange: (draft: AutomationDraft) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent) => void;
  onRun?: () => void;
  onDelete?: () => void;
  onOpenSession: (sessionId: string) => void | Promise<void>;
}) {
  const [tab, setTab] = useState<"settings" | "history">("settings");
  const settingsTabId = useId();
  const historyTabId = useId();
  const tabPanelId = useId();
  const providerConnected = useAutomationProviderConnections();
  const controlsBeside = useAutomationControlsBeside();
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const folderOptions = useAutomationSessionFolderOptions(
    draft.cwd,
    draft.sessionFolderId,
  );
  const triggerReady = (kind: AutomationTriggerKind) =>
    kind === "time" || providerConnected[kind];
  const triggerPicker = useAutomationTriggerPicker({
    triggers: draft.triggers,
    triggerReady,
    onChange: (triggers) => onChange(applyTriggers(draft, triggers)),
  });
  const valid =
    draft.name.trim().length > 0 &&
    draft.prompt.trim().length > 0 &&
    looksLikeProject(draft.cwd) &&
    draft.model.length > 0;
  const historyAvailable = Boolean(draft.id);
  const showingHistory = historyAvailable && tab === "history";

  return (
    <form className="flex min-h-0 min-w-0 flex-1 flex-col" onSubmit={onSubmit}>
      <AutomationEditorHeader
        draft={draft}
        recents={recents}
        saving={saving}
        running={running}
        dirty={dirty}
        valid={valid}
        settingsTabId={settingsTabId}
        historyTabId={historyTabId}
        tabPanelId={tabPanelId}
        historyAvailable={historyAvailable}
        showingHistory={showingHistory}
        onTabChange={setTab}
        onChange={onChange}
        onClose={onClose}
        onRun={onRun}
        onDelete={onDelete}
      />
      <div
        ref={lockOverscroll}
        id={historyAvailable ? tabPanelId : undefined}
        role={historyAvailable ? "tabpanel" : undefined}
        aria-labelledby={
          historyAvailable
            ? showingHistory
              ? historyTabId
              : settingsTabId
            : undefined
        }
        className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-none"
      >
        {!showingHistory ? (
          <AutomationEditorSettings
            draft={draft}
            controlsBeside={controlsBeside}
            triggerPicker={triggerPicker}
            folderOptions={folderOptions}
            onChange={onChange}
          />
        ) : (
          <AutomationRunHistory
            runs={runs}
            draft={draft}
            onOpenSession={onOpenSession}
          />
        )}
      </div>
    </form>
  );
}
