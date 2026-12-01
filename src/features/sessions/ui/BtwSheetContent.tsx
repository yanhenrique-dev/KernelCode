import { RefreshCw } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";

import { AgentTranscript } from "./AgentTranscript";
import { Composer } from "./Composer";
import {
  HARNESS_TITLE,
  type Block,
  type BtwThread,
  type HarnessId,
} from "../model/session";

type Props = {
  activeTabId: string | null;
  blocks: Block[];
  busy: boolean;
  visible: boolean;
  open: boolean;
  cwd?: string;
  harness: HarnessId;
  model: string;
  modelSettings: Record<string, string>;
  persisted?: BtwThread;
  seedKey: number;
  initialDraft: string;
  enabled: boolean;
  focused: boolean;
  canAsk: boolean;
  running: boolean;
  onSaveNote?: (text: string) => void | Promise<void>;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
  onRetry: () => void;
  onDraftChange: (text: string) => void;
  onModelChange: (harness: HarnessId, model: string) => void;
  onModelSettingsChange: (settings: Record<string, string>) => void;
  onStop: () => void;
  onSubmit: (text: string) => boolean;
};

/** The active side thread's transcript, failure banner and composer. */
export function BtwSheetContent({
  activeTabId,
  blocks,
  busy,
  visible,
  open,
  cwd,
  harness,
  model,
  modelSettings,
  persisted,
  seedKey,
  initialDraft,
  enabled,
  focused,
  canAsk,
  running,
  onSaveNote,
  onOpenFile,
  onOpenDiff,
  onRetry,
  onDraftChange,
  onModelChange,
  onModelSettingsChange,
  onStop,
  onSubmit,
}: Props) {
  const { t } = useLocale();

  return (
    <>
      <div className="btw-sheet-body min-h-0 flex-1">
        <AgentTranscript
          key={activeTabId ?? ""}
          blocks={blocks}
          busy={busy}
          visible={visible && open}
          cwd={cwd}
          harness={harness}
          model={model}
          modelSettings={modelSettings}
          onSaveNote={onSaveNote}
          onOpenFile={onOpenFile}
          onOpenDiff={onOpenDiff}
        />
      </div>
      {persisted?.status === "error" ? (
        <div className="btw-sheet-body shrink-0 px-5 pb-3">
          <div className="btw-error" role="alert">
            <div className="min-w-0">
              <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-red-200/70">
                {t("mono.habit.outcome_failed")}
              </div>
              <div className="mt-1 text-[12px] leading-4.5 text-red-100/75">
                {persisted.error ||
                  t("btw.could_not_answer", { harness: HARNESS_TITLE[harness] })}
              </div>
            </div>
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-red-100/80 transition-colors hover:bg-red-200/10 hover:text-red-50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-red-200/60"
            >
              <RefreshCw aria-hidden className="size-3" strokeWidth={1.75} />
              {t("queue.retry")}
            </button>
          </div>
        </div>
      ) : null}
      {/* Same inset as the docked composer, so the morph starts on its box. */}
      <div className="btw-sheet-composer shrink-0 p-1.5 pt-0">
        {activeTabId ? (
          <Composer
            key={`${activeTabId}:${seedKey}`}
            compact
            enabled={enabled}
            disabled={!canAsk}
            focused={focused}
            harness={harness}
            model={model}
            modelSettings={modelSettings}
            runtimeMode="supervised"
            cwd={cwd ?? "~"}
            executionCwd={cwd ?? "~"}
            sessionId={activeTabId}
            hideProjectPicker
            hideBranchPicker
            hideTopBar
            allowAttachments={false}
            placeholder={t("btw.ph")}
            inputAriaLabel={t("btw.question_aria")}
            allowedModelHarnesses={[harness]}
            initialDraft={initialDraft}
            onDraftChange={onDraftChange}
            onFocus={() => {}}
            onCwdChange={() => {}}
            onModelChange={onModelChange}
            onModelSettingsChange={onModelSettingsChange}
            onRuntimeModeChange={() => {}}
            busy={running}
            allowBusySubmit={false}
            onStop={onStop}
            onSubmit={(text) => onSubmit(text)}
          />
        ) : null}
      </div>
    </>
  );
}
