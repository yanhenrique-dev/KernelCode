import { useLocale } from "../../../shared/lib/locale";
import type { ComposerProps } from "./ComposerContract";
import type { ComposerHandlers } from "./ComposerHandlers";
import type { ComposerState } from "./ComposerState";
import { ComposerBox } from "./ComposerBox";
import { ComposerNotices } from "./ComposerNotices";
import { ComposerOverlays } from "./ComposerOverlays";
import { ComposerRunnerMount } from "./ComposerRunnerMount";
import { ComposerToolbarHost } from "./ComposerToolbarHost";
import { ComposerWorkspaceBar } from "./ComposerWorkspaceBar";
import { useComposerOverlayProps } from "./useComposerOverlayProps";

type Props = {
  composerProps: ComposerProps;
  state: ComposerState;
  handlers: ComposerHandlers;
};

/** The composer surface: workspace bar, notices, overlays, box and runner. */
export function ComposerView({ composerProps, state, handlers }: Props) {
  const { t } = useLocale();
  const shell = composerProps.shell ?? false;
  const compact = composerProps.compact ?? false;
  const {
    ref,
    boxRef,
    highlightRef,
    overlay,
    draftApi,
    attachmentsApi,
    modes,
    mcp,
  } = state;
  const {
    resendEdited,
    exitEditMode,
    submit,
    sendGoalSubcommand,
    onComposerKeyDown,
    onKeyDown,
    onPaste,
    handleInput,
    syncHighlightScroll,
  } = handlers;

  // The inset layout keeps the box to the prompt and its actions; where the
  // work runs, and how full the context is, sit on the line beneath it. Its
  // top padding matches the composer's own bottom padding, and the right
  // padding centres the 14px context ring under the send button (border 1px,
  // toolbar px-2, half of the 26px button: 22px in, less half the ring).
  const workspaceBarOutside = state.insetLayout;
  // Without the bar above it, the field's own top padding is the box's top
  // edge. The field also starts two lines tall there, whether it is centred
  // in an empty session (`shell`) or docked under a transcript, so both look
  // the same: `rows` sets the natural height and `min-h-16` (two 22px lines
  // plus the padding) keeps resizing from collapsing it.
  const fieldPadding = workspaceBarOutside
    ? "pt-3.5 pb-1.5 min-h-16"
    : shell
      ? "py-4"
      : "py-3";
  const placeholderText = state.worktreeRemoved
    ? t("composer.ph_worktree")
    : state.inboxCard
      ? t("composer.ph_inbox")
      : state.noteCard
        ? t("composer.ph_note")
        : (composerProps.placeholder ?? t("composer.ph_default"));
  const focusComposer = () => ref.current?.focus();
  const workspaceBar = (
    <ComposerWorkspaceBar
      hidden={state.hideTopBar}
      outside={workspaceBarOutside}
      project={{
        remote: state.remote,
        hideProjectPicker: state.hideProjectPicker,
        cwd: state.cwd,
        executionCwd: state.executionCwd,
        recents: state.recents,
        projectLogoPath: state.projectLogoPath,
        enabled: state.enabled,
        worktreeRemoved: state.worktreeRemoved,
        onCwdChange: composerProps.onCwdChange,
        onNewTerminal: composerProps.onNewTerminal,
      }}
      worktree={{
        hideBranchPicker: state.hideBranchPicker,
        draftWorkspace: composerProps.draftWorkspace ?? false,
        workspaceMode: composerProps.workspaceMode,
        resolvedWorktreeBase: state.resolvedWorktreeBase,
        busy: state.busy,
        branch: state.branch,
        onWorkspaceModeChange: composerProps.onWorkspaceModeChange,
        onWorktreeBaseChange: composerProps.onWorktreeBaseChange,
        onBranchChange: composerProps.onBranchChange,
        onWorktreeChange: composerProps.onWorktreeChange,
        onManageWorktrees: composerProps.onManageWorktrees,
      }}
      context={{
        usage: composerProps.context,
        compacting: composerProps.compacting ?? false,
        compactSupported: composerProps.compactSupported ?? false,
        onCompactContext: composerProps.onCompactContext,
        anchor: boxRef,
      }}
      onFocus={focusComposer}
    />
  );
  // A session-folder pick turns the slash command into text the picker owns.
  const dismissSessionFolder = () => overlay.setSessionFolderOpen(false);
  const notices = (
    <ComposerNotices
      harness={state.harness}
      model={state.model}
      onUseModel={composerProps.onModelChange}
      usageLimit={composerProps.usageLimit}
      onResume={composerProps.onUsageLimitResume}
      onResumeAtReset={composerProps.onUsageLimitResumeAtReset}
      onDismiss={composerProps.onUsageLimitDismiss}
      messages={composerProps.queuedMessages ?? []}
      status={composerProps.queueStatus}
      onDelete={composerProps.onDeleteQueuedMessage}
      onEdit={composerProps.onEditQueuedMessage}
      onEditingChange={composerProps.onQueuedMessageEditingChange}
      onSteer={composerProps.onSteerQueuedMessage}
      onQueueResume={composerProps.onResumeQueue}
    >
      {composerProps.children}
    </ComposerNotices>
  );
  const overlayProps = useComposerOverlayProps({
    shell,
    compact,
    beforeComposer: notices,
    question: composerProps.question,
    onQuestionReply: composerProps.onQuestionReply,
    onQuestionInteraction: composerProps.onQuestionInteraction,
    mcp,
    focus: focusComposer,
    overlay,
    skill: {
      ranked: state.rankedSkills,
      onPick: handlers.pickSkill,
      createSkill: handlers.createSkill,
      startSkillCreation: handlers.startSkillCreation,
      cancelSkillCreation: handlers.cancelSkillCreation,
    },
    mention: {
      open: state.mentionOpen,
      files: state.rankedFiles,
      loading: state.mentionLoading,
      notesEnabled: state.notesEnabled,
      onPick: handlers.pickMention,
    },
    folder: {
      onPick: handlers.pickSessionFolder,
      onDismiss: dismissSessionFolder,
    },
    executionCwd: state.executionCwd,
  });
  return (
    <div
      data-composer
      className={`relative shrink-0 ${shell || compact ? "" : "p-1.5 pt-0"}`}
      onMouseDown={state.disabled ? undefined : composerProps.onFocus}
      onKeyDownCapture={state.disabled ? undefined : onComposerKeyDown}
    >
      <ComposerOverlays {...overlayProps}>
        <ComposerBox
          boxRef={boxRef}
          editing={resendEdited}
          fileDrag={attachmentsApi.fileDrag}
          attachments={attachmentsApi.attachments}
          duplicateFlag={attachmentsApi.duplicateFlag}
          onRemoveAttachment={attachmentsApi.removeAttachment}
          workspaceBar={workspaceBarOutside ? null : workspaceBar}
          workspaceBarOutside={workspaceBarOutside}
          pasteError={attachmentsApi.pasteError}
          inboxCard={state.inboxCard}
          noteCard={state.noteCard}
          onInboxCardDismiss={composerProps.onInboxCardDismiss}
          onNoteCardDismiss={composerProps.onNoteCardDismiss}
          field={{
            textareaRef: ref,
            highlightRef,
            draft: draftApi.draft,
            mode: state.leadingMode,
            names: state.skillNames,
            mentions: state.mentionIndex.labels,
            mcpTags: mcp.selected,
            modeIndent: state.modeIndent,
            fieldPadding,
            navigationEmpty: state.navigationEmpty,
            autocorrect: state.autocorrect,
            mountDraft: draftApi.mountDraft,
            placeholder: placeholderText,
            inputAriaLabel: composerProps.inputAriaLabel,
            disabled: state.disabled,
            onFocus: composerProps.onFocus,
            onKeyDown,
            onPaste,
            onScroll: syncHighlightScroll,
            onTokens: overlay.syncTokensFromTextarea,
            onInput: handleInput,
          }}
          controls={
            <ComposerToolbarHost
              compact={compact}
              workspaceBarOutside={workspaceBarOutside}
              overlay={overlay}
              modes={modes}
              attachmentsSupported={state.attachmentsSupported}
              remote={state.remote}
              remoteFeatures={state.remoteFeatures}
              harness={state.harness}
              hasGoalSkill={state.hasGoalSkill}
              hideTopBar={!!state.hideTopBar}
              showDraft={!!state.canSaveDraft && !!composerProps.onSaveDraft}
              onUpload={attachmentsApi.openAttachmentPicker}
              model={{
                harness: state.harness,
                model: state.model,
                values: state.modelSettings,
                allowedHarnesses: composerProps.allowedModelHarnesses,
                project: state.cwd,
                hideSettings: state.controlsBeside,
                hotkeys: (composerProps.hotkeys ?? false) && state.enabled,
                controlsBeside: state.controlsBeside,
                runtimeMode: state.runtimeMode,
                busy: state.busy,
                onChange: composerProps.onModelChange,
                onSettingsChange: composerProps.onModelSettingsChange,
                onRuntimeModeChange: composerProps.onRuntimeModeChange,
                onFocus: focusComposer,
              }}
              editing={{ active: resendEdited, onExit: exitEditMode }}
              action={{
                busy: state.busy,
                disabled: state.disabled,
                hasValue: draftApi.hasValue && !state.worktreeRemoved,
                allowBusySubmit: composerProps.allowBusySubmit ?? true,
                label: modes.draftActive
                  ? t("composer.save_draft")
                  : t("composer.send"),
                onSend: () => submit(ref.current?.value ?? ""),
                onStop: () => composerProps.onStop?.(),
              }}
              onGoalCommand={(arg) => {
                if (arg) sendGoalSubcommand(arg);
                else modes.activateGoal();
              }}
            />
          }
        />
        {workspaceBarOutside ? workspaceBar : null}
        <ComposerRunnerMount
          boxRef={boxRef}
          cwd={state.cwd}
          busy={state.busy}
          enabled={state.enabled}
          remote={state.remote}
          runnerEnabled={state.runnerEnabled}
        />
      </ComposerOverlays>
    </div>
  );
}
