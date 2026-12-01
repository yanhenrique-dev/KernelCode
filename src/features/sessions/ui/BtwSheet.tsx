import { useMemo } from "react";

import { GlassBackdrop } from "../../../shared/ui/GlassBackdrop";
import { useLocale } from "../../../shared/lib/locale";
import { BtwQuestionBurst } from "./BtwQuestionBurst";
import { BtwSheetContent } from "./BtwSheetContent";
import { BtwSheetHeader } from "./BtwSheetHeader";
import {
  useBtwSheetMorph,
  useBtwSheetShortcuts,
} from "./BtwSheetEffects";
import { btwThreadBlocks } from "../model/btw";
import {
  useBtwConversation,
  type BtwConversation,
} from "./BtwConversation";

/**
 * The side conversation over the transcript: tabs for every side thread in
 * the session, the active thread, and a composer for it. It morphs out of
 * the session's composer box and folds back into it on close.
 */
export function BtwSheet({
  btw,
  cwd,
  visible = true,
  origin,
  onSaveNote,
  onOpenFile,
  onOpenDiff,
}: {
  btw: BtwConversation;
  cwd?: string;
  visible?: boolean;
  /** The session composer's box, which the sheet grows out of. */
  origin?: () => HTMLElement | null;
  onSaveNote?: (text: string) => void | Promise<void>;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
}) {
  const { t } = useLocale();
  const { open, rendered, tabs, activeTabId, messages, persisted, running } =
    btw;
  const harness = btw.harness;
  // The side thread renders through the main transcript, so it anchors,
  // follows, and folds its work exactly like the conversation behind it.
  const threadBlocks = useMemo(
    () =>
      btwThreadBlocks({
        messages,
        pendingBlocks: btw.pendingBlocks,
        running,
        updatedAt: persisted?.updatedAt,
        harness,
        model: btw.model,
      }),
    [
      messages,
      btw.pendingBlocks,
      running,
      persisted?.updatedAt,
      harness,
      btw.model,
    ],
  );
  const {
    sheetRef,
    glassRef,
    contentRef,
    overlayRef,
    frameRef,
    burst,
    dismissBurst,
  } = useBtwSheetMorph({
    open,
    rendered,
    origin,
    onFinishClose: btw.finishClose,
  });
  useBtwSheetShortcuts({
    sheetRef,
    open,
    visible,
    activeTabId,
    seedKey: btw.seed.key,
    onClose: btw.close,
  });

  if (!rendered) return null;

  return (
    <div
      data-btw-overlay
      data-state={open ? "open" : "closed"}
      inert={!open}
      ref={overlayRef}
      className="btw-overlay absolute inset-0 z-40"
    >
      <div aria-hidden className="absolute inset-0" onMouseDown={btw.close} />
      <section
        ref={sheetRef}
        role="dialog"
        aria-label={t("btw.sheet_title")}
        className="btw-sheet absolute inset-x-0 bottom-0 isolate mx-auto w-full max-w-4xl"
      >
        <GlassBackdrop
          ref={glassRef}
          className="btw-sheet-glass popover-backdrop"
        />
        <div
          ref={contentRef}
          className="relative z-[1] flex h-full flex-col font-sans text-sm text-content"
        >
          <BtwSheetHeader
            tabs={tabs}
            activeTabId={activeTabId}
            canStartDraft={btw.canStartDraft}
            onSelectTab={btw.selectTab}
            onCloseTab={btw.closeTab}
            onStartDraft={btw.startDraft}
            onClose={btw.close}
          />
          <BtwSheetContent
            activeTabId={activeTabId}
            blocks={threadBlocks}
            busy={running}
            visible={visible}
            open={open}
            cwd={cwd}
            harness={harness}
            model={btw.model}
            modelSettings={btw.modelSettings}
            persisted={persisted}
            seedKey={btw.seed.key}
            initialDraft={btw.seed.text}
            enabled={visible && open}
            focused={visible && open && !running}
            canAsk={btw.canAsk}
            running={running}
            onSaveNote={onSaveNote}
            onOpenFile={onOpenFile}
            onOpenDiff={onOpenDiff}
            onRetry={btw.retry}
            onDraftChange={btw.changeDraft}
            onModelChange={btw.changeModel}
            onModelSettingsChange={btw.changeModelSettings}
            onStop={btw.stop}
            onSubmit={(text) => btw.submit(text)}
          />
        </div>
      </section>
      <div ref={frameRef} aria-hidden className="btw-morph-frame" />
      {burst ? (
        <BtwQuestionBurst
          key={burst.key}
          rect={burst}
          onDone={dismissBurst}
        />
      ) : null}
    </div>
  );
}

export { useBtwConversation };
export type { BtwConversation };
export type { BtwTab } from "./BtwThreadTabs";
