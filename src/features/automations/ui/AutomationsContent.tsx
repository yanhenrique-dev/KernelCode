import { AlertCircle, LoaderCircle } from "../../../shared/ui/icons";
import { AutomationPicker } from "./AutomationBrowser";
import { AutomationEditor } from "./AutomationEditor";
import { AutomationsSidebar } from "./AutomationsSidebar";
import { useAutomationsController } from "./useAutomationsController";
import type { RecentProject } from "../../projects/model/recents";
import type { Automation, AutomationRun } from "../model/automations";

export type AutomationsContentProps = {
  cwd?: string;
  scopeProject?: string;
  recents: RecentProject[];
  onLaunch: (
    automation: Automation,
    run: AutomationRun,
  ) => void | Promise<void>;
  onOpenSession: (sessionId: string) => void | Promise<void>;
};

export function AutomationsContent(props: AutomationsContentProps) {
  const {
    scoped,
    runs,
    query,
    setQuery,
    loading,
    error,
    selected,
    draft,
    setDraft,
    saving,
    running,
    editorDraft,
    activeId,
    beginCreate,
    beginBlank,
    beginFromTemplate,
    closeEditor,
    save,
    run,
    remove,
    toggle,
    select,
    openSession,
  } = useAutomationsController(props);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 text-content">
      <AutomationsSidebar
        automations={scoped}
        query={query}
        onQueryChange={setQuery}
        loading={loading}
        activeId={activeId}
        onCreate={beginCreate}
        onSelect={select}
        onToggle={(automation, enabled) => void toggle(automation, enabled)}
      />

      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        {error ? (
          <div
            role="alert"
            className="m-4 flex shrink-0 items-start gap-2 rounded-lg border border-red-400/20 bg-red-400/8 px-3 py-2 text-[12px] text-red-300"
          >
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>{error}</span>
          </div>
        ) : null}
        {loading && !editorDraft ? (
          <div className="grid min-h-0 flex-1 place-items-center text-content/35">
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
          </div>
        ) : editorDraft ? (
          <AutomationEditor
            key={editorDraft.id ?? "new"}
            draft={editorDraft}
            recents={props.recents}
            runs={editorDraft.id ? runs : []}
            saving={saving}
            running={editorDraft.id === running}
            dirty={draft != null}
            onChange={setDraft}
            onClose={closeEditor}
            onSubmit={(event) => {
              void save(event, editorDraft);
            }}
            onRun={
              selected && editorDraft.id
                ? () => void run(selected)
                : undefined
            }
            onDelete={
              selected && editorDraft.id
                ? () => void remove(selected)
                : undefined
            }
            onOpenSession={openSession}
          />
        ) : (
          <AutomationPicker onBlank={beginBlank} onPick={beginFromTemplate} />
        )}
      </main>
    </div>
  );
}
