import { useLocale } from "../../../shared/lib/locale";
import { useSyncExternalStore, type ReactNode } from "react";
import { PetsSettings } from "./PetsSettings";
import {
  loadTranscriptAnchor,
  loadTranscriptLayout,
  saveTranscriptAnchor,
  saveTranscriptLayout,
  subscribeTranscriptAnchor,
  subscribeTranscriptLayout,
} from "../model/appearance";
import {
  saveComposerAutocorrect,
  saveEditDiffCounts,
  saveHtmlPreview,
  saveMessageOutline,
  savePacedReveal,
  useEditDiffCounts,
  useHtmlPreview,
  useMessageOutline,
  usePacedReveal,
  useComposerAutocorrect,
} from "../model/displayPrefs";
import {
  loadComposerRunner,
  loadDiffViewer,
  loadFollowUpBehavior,
  loadFormatOnSave,
  loadGridArcadeEnabled,
  loadModelControls,
  saveComposerRunner,
  saveDiffViewer,
  saveFollowUpBehavior,
  saveFormatOnSave,
  saveGridArcadeEnabled,
  saveModelControls,
  subscribeComposerRunner,
  subscribeDiffViewer,
  subscribeFollowUpBehavior,
  subscribeFormatOnSave,
  subscribeGridArcadeEnabled,
  subscribeModelControls,
} from "../model/settings";
import { CardSection, Group, Row, Segmented, Toggle } from "./controls";

/** A quieter second line for a row: conditions and exceptions, not a label. */
function Hint({ children }: { children: ReactNode }) {
  return (
    <span className="mt-1 block text-[11px] leading-relaxed text-content/50">
      {children}
    </span>
  );
}

export function ChatPage() {
  const { t } = useLocale();
  const pacedReveal = usePacedReveal();
  // The transcript, composer and diff preferences are shared stores: another
  // settings window or a second app window writes the same keys.
  const transcriptLayout = useSyncExternalStore(
    subscribeTranscriptLayout,
    loadTranscriptLayout,
  );
  const transcriptAnchor = useSyncExternalStore(
    subscribeTranscriptAnchor,
    loadTranscriptAnchor,
  );
  const modelControls = useSyncExternalStore(
    subscribeModelControls,
    loadModelControls,
  );
  const diffViewer = useSyncExternalStore(subscribeDiffViewer, loadDiffViewer);
  const composerRunner = useSyncExternalStore(
    subscribeComposerRunner,
    loadComposerRunner,
  );
  const gridArcadeEnabled = useSyncExternalStore(
    subscribeGridArcadeEnabled,
    loadGridArcadeEnabled,
  );
  const followUpBehavior = useSyncExternalStore(
    subscribeFollowUpBehavior,
    loadFollowUpBehavior,
  );
  const formatOnSave = useSyncExternalStore(
    subscribeFormatOnSave,
    loadFormatOnSave,
  );
  const composerAutocorrect = useComposerAutocorrect();
  const editDiffCounts = useEditDiffCounts();
  const htmlPreview = useHtmlPreview();
  const messageOutline = useMessageOutline();

  return (
    <>
      <Group
        title={t("settings.chat.transcript.title")}
        description={t("settings.chat.transcript.description")}
      >
        <Row
          id="transcript-layout"
          label={t("settings.chat.transcript_layout.label")}
          description={t("settings.chat.transcript_layout.description")}
        >
          <Segmented
            label={t("settings.chat.transcript_layout.label")}
            value={transcriptLayout}
            options={[
              {
                value: "full",
                label: t("settings.chat.transcript_layout.full"),
              },
              {
                value: "chat",
                label: t("settings.chat.transcript_layout.chat"),
              },
            ]}
            onChange={saveTranscriptLayout}
          />
        </Row>
        <Row
          id="anchor-prompts"
          label={t("settings.chat.anchor_prompts.label")}
          description={t("settings.chat.anchor_prompts.description")}
        >
          <Toggle
            label={t("settings.chat.anchor_prompts.label")}
            on={transcriptAnchor}
            onChange={saveTranscriptAnchor}
          />
        </Row>
        <Row
          id="message-outline"
          label={t("settings.chat.message_outline.label")}
          description={t("settings.chat.message_outline.description")}
        >
          <Toggle
            label={t("settings.chat.message_outline.label")}
            on={messageOutline}
            onChange={saveMessageOutline}
          />
        </Row>
        <Row
          id="edit-line-counts"
          label={t("settings.chat.edit_counts.label")}
          description={t("settings.chat.edit_counts.description")}
        >
          <Toggle
            label={t("settings.chat.edit_counts.label")}
            on={editDiffCounts}
            onChange={saveEditDiffCounts}
          />
        </Row>
        <Row
          id="paced-reveal"
          label={t("settings.chat.paced_reveal")}
          description={
            <>
              {t("settings.chat.paced_reveal.description")}
              <Hint>{t("settings.chat.paced_reveal.hint_reduced")}</Hint>
            </>
          }
        >
          <Toggle
            label={t("settings.chat.paced_reveal")}
            on={pacedReveal}
            onChange={savePacedReveal}
          />
        </Row>
      </Group>

      <Group
        title={t("settings.chat.composer.title")}
        description={t("settings.chat.composer.description")}
      >
        <Row
          id="follow-up"
          label={t("settings.chat.follow_up.label")}
          description={
            <>
              {t("settings.chat.follow_up.description")}
              <Hint>{t("settings.chat.follow_up.hint")}</Hint>
            </>
          }
        >
          <Segmented
            label={t("settings.chat.follow_up.label")}
            value={followUpBehavior}
            options={[
              { value: "queue", label: t("settings.chat.follow_up.queue") },
              { value: "steer", label: t("settings.chat.follow_up.steer") },
            ]}
            onChange={saveFollowUpBehavior}
          />
        </Row>
        <Row
          id="model-controls"
          label={t("settings.chat.model_controls.label")}
          description={
            <>
              {t("settings.chat.model_controls.description")}
              <Hint>{t("settings.chat.model_controls.hint")}</Hint>
            </>
          }
        >
          <Segmented
            label={t("settings.chat.model_controls.label")}
            value={modelControls}
            options={[
              { value: "menu", label: t("settings.chat.model_controls.menu") },
              {
                value: "beside",
                label: t("settings.chat.model_controls.beside"),
              },
            ]}
            onChange={saveModelControls}
          />
        </Row>
        <Row
          id="composer-autocorrect"
          label={t("settings.chat.autocorrect.label")}
          description={t("settings.chat.autocorrect.description")}
        >
          <Toggle
            label={t("settings.chat.autocorrect.label")}
            on={composerAutocorrect}
            onChange={saveComposerAutocorrect}
          />
        </Row>
      </Group>

      <Group
        title={t("settings.chat.editor_diffs.title")}
        description={t("settings.chat.editor_diffs.description")}
      >
        <Row
          id="html-preview"
          label={t("settings.chat.html_preview.label")}
          description={t("settings.chat.html_preview.description")}
        >
          <Toggle
            label={t("settings.chat.html_preview.label")}
            on={htmlPreview}
            onChange={saveHtmlPreview}
          />
        </Row>
        <Row
          id="format-on-save"
          label={t("settings.chat.format_on_save.label")}
          description={t("settings.chat.format_on_save.description")}
        >
          <Toggle
            label={t("settings.chat.format_on_save.label")}
            on={formatOnSave}
            onChange={saveFormatOnSave}
          />
        </Row>
        <Row
          id="diff-view"
          label={t("settings.chat.diff_view.label")}
          description={t("settings.chat.diff_view.description")}
        >
          <Segmented
            label={t("settings.chat.diff_view.label")}
            value={diffViewer}
            options={[
              { value: "editor", label: t("settings.chat.editor.title") },
              { value: "unified", label: t("settings.chat.diff_view.unified") },
            ]}
            onChange={saveDiffViewer}
          />
        </Row>
      </Group>

      <Group
        title={t("settings.chat.fun.title")}
        description={t("settings.chat.fun.description")}
      >
        <Row
          id="composer-mascot"
          label={t("settings.experimental.composer_mascot.label")}
          description={
            <>
              {t("settings.experimental.composer_mascot.description")}
              <Hint>{t("settings.experimental.composer_mascot.hint")}</Hint>
            </>
          }
        >
          <Toggle
            label={t("settings.experimental.composer_mascot.label")}
            on={composerRunner}
            onChange={saveComposerRunner}
          />
        </Row>
        <Row
          id="empty-session-games"
          label={t("settings.experimental.empty_session_games.label")}
          description={
            <>
              {t("settings.experimental.empty_session_games.description")}
              <Hint>{t("settings.experimental.empty_session_games.hint")}</Hint>
            </>
          }
        >
          <Toggle
            label={t("settings.experimental.empty_session_games.label")}
            on={gridArcadeEnabled}
            onChange={saveGridArcadeEnabled}
          />
        </Row>
        <CardSection
          id="pets"
          title={t("settings.appearance.pets.label")}
          description={t("settings.appearance.pets.description")}
        >
          <PetsSettings />
        </CardSection>
      </Group>
    </>
  );
}
