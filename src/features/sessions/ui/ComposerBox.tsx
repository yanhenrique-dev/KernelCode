import type { ComponentProps, ReactNode, RefObject } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { InboxMiniCard } from "../../inbox/ui/InboxMiniCard";
import { NoteMiniCard } from "../../notes/ui/NoteMiniCard";
import type { InboxComposerCard } from "../../inbox/model/githubTasks";
import type { NoteComposerCard } from "../../notes/data/notes";
import type { Attachment } from "../model/session";
import { AttachmentGallery } from "./AttachmentGallery";
import { ComposerField } from "./ComposerField";

type FieldProps = ComponentProps<typeof ComposerField>;

export type ComposerBoxProps = {
  boxRef: RefObject<HTMLDivElement | null>;
  editing: boolean;
  fileDrag: boolean;
  attachments: Attachment[];
  duplicateFlag: { ids: string[]; token: number };
  onRemoveAttachment: (id: string) => void;
  /** The context bar when it sits inside the box; `null` when hidden. */
  workspaceBar: ReactNode;
  workspaceBarOutside: boolean;
  pasteError: string | null;
  inboxCard?: InboxComposerCard;
  noteCard?: NoteComposerCard;
  onInboxCardDismiss?: () => void;
  onNoteCardDismiss?: () => void;
  field: Omit<FieldProps, "workspaceBarOutside">;
  controls: ReactNode;
};

/** The composer box: border, drop hint, attachments, cards, field and controls. */
export function ComposerBox({
  boxRef,
  editing,
  fileDrag,
  attachments,
  duplicateFlag,
  onRemoveAttachment,
  workspaceBar,
  workspaceBarOutside,
  pasteError,
  inboxCard,
  noteCard,
  onInboxCardDismiss,
  onNoteCardDismiss,
  field,
  controls,
}: ComposerBoxProps) {
  const { t } = useLocale();

  return (
    <div
      ref={boxRef}
      data-composer-box
      data-composer-editing={editing ? "" : undefined}
      className={`relative z-10 border ${
        editing
          ? "edit-last-turn-composer rounded-lg"
          : "rounded-lg border-content/10 has-focus:border-content/20"
      } ${
        fileDrag
          ? "border-accent/60"
          : editing
            ? ""
            : "border-content/10 has-focus:border-content/20"
      }`}
    >
      {fileDrag ? (
        <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-[inherit] bg-accent/8 text-[12px] text-content/70">
          {t("composer.drop")}
        </div>
      ) : null}
      {attachments.length > 0 ? (
        <AttachmentGallery
          attachments={attachments}
          flaggedIds={duplicateFlag.ids}
          flagToken={duplicateFlag.token}
          onRemove={onRemoveAttachment}
        />
      ) : null}

      {workspaceBarOutside ? null : workspaceBar}

      {pasteError ? (
        <p role="alert" className="px-3 pt-2 text-xs text-red-400">
          {pasteError}
        </p>
      ) : null}

      {inboxCard ? (
        <InboxMiniCard card={inboxCard} onDismiss={onInboxCardDismiss} />
      ) : null}

      {noteCard ? (
        <NoteMiniCard card={noteCard} onDismiss={onNoteCardDismiss} />
      ) : null}

      <ComposerField {...field} workspaceBarOutside={workspaceBarOutside} />
      {controls}
    </div>
  );
}
