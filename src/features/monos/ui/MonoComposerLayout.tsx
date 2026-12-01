import {
  lazy,
  Suspense,
  useLayoutEffect,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import type { Translate } from "../../../shared/lib/locale";
import { SmilePlus } from "../../../shared/ui/icons";
import { resizeComposer } from "../../sessions/model/composerResize";
import type { Attachment } from "../../sessions/model/session";
import { AttachmentChip } from "../../sessions/ui/AttachmentChip";
import { MonoComposerAttachButton } from "./MonoComposerFieldControls";

// Loaded on first open, with its emoji data, so neither weighs on startup.
const EmojiPickerPopover = lazy(() =>
  import("../../../shared/ui/EmojiPicker").then((module) => ({
    default: module.EmojiPickerPopover,
  })),
);

/** Tallest the field grows before it scrolls, in px. */
const MAX_HEIGHT = 160;
/** The quiet buttons under the input: a glyph that gains a backdrop on hover. */
const TOOL_BUTTON =
  "grid size-6.5 shrink-0 place-items-center rounded-md text-content/55 transition-colors hover:bg-content/8 hover:text-content disabled:opacity-50";

type ToolbarProps = {
  t: Translate;
  disabled: boolean;
  onAttach: () => void;
  emojiButton: RefObject<HTMLButtonElement | null>;
  emojiOpen: boolean;
  onToggleEmoji: () => void;
  onInsertEmoji: (emoji: string) => void;
  onDismissEmoji: () => void;
  tools?: ReactNode;
  controls?: ReactNode;
};

/**
 * Fits the field to its text without moving the transcript above it, and
 * decides whether attachments or a wrapped line need the inline field to move
 * above the buttons.
 */
export function useMonoComposerLayout({
  text,
  inline,
  attachmentCount,
  field,
  inlineMeasure,
}: {
  text: string;
  inline: boolean;
  attachmentCount: number;
  field: RefObject<HTMLTextAreaElement | null>;
  inlineMeasure: RefObject<HTMLTextAreaElement | null>;
}) {
  const [multiline, setMultiline] = useState(false);
  const stacked = inline && (multiline || attachmentCount > 0);

  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    const measure = inlineMeasure.current;
    const fit = () => {
      if (!el.clientWidth) return;
      if (measure?.clientWidth) {
        // Always measure at the inline width. Expanding the field above the
        // buttons must not make it collapse again just because it is wider.
        const style = getComputedStyle(measure);
        const singleLineHeight =
          Number.parseFloat(style.lineHeight) +
          Number.parseFloat(style.paddingTop) +
          Number.parseFloat(style.paddingBottom);
        setMultiline(measure.scrollHeight > singleLineHeight + 1);
      }
      // Holds the input's height while measuring, as sessions do, so the
      // transcript above never grows for a moment and loses its bottom pin.
      resizeComposer(el, MAX_HEIGHT);
      el.style.overflowY = el.scrollHeight > MAX_HEIGHT ? "auto" : "hidden";
    };
    fit();
    // An empty field stays one line at any width, so once measured, resizing
    // the panes beside it need not measure it every frame.
    const sized = measure ?? el;
    if (!text && sized.clientWidth) return;
    let width = sized.clientWidth;
    const observer = new ResizeObserver(() => {
      // Only a new width can rewrap the text; growing taller is our own doing.
      if (sized.clientWidth === width) return;
      width = sized.clientWidth;
      fit();
    });
    observer.observe(sized);
    return () => observer.disconnect();
  }, [text, multiline, stacked, field, inlineMeasure]);

  return { multiline, stacked };
}

export function MonoComposerBox({
  box,
  fileDrag,
  children,
}: {
  box: RefObject<HTMLDivElement | null>;
  fileDrag: boolean;
  children: ReactNode;
}) {
  return (
    <div
      ref={box}
      className={`agent-chat-composer relative rounded-lg border bg-content/3 backdrop-blur-sm ${fileDrag ? "border-accent/60" : "border-content/10 has-focus:border-content/20"}`}
    >
      {children}
    </div>
  );
}

export function MonoComposerDropOverlay({ t }: { t: Translate }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-lg bg-accent/8 text-[12px] text-content/70">
      {t("composer.drop")}
    </div>
  );
}

export function MonoComposerDropError({ message }: { message: string }) {
  return (
    <p role="alert" className="px-3 pt-2 text-xs text-red-400">
      {message}
    </p>
  );
}

export function MonoComposerAttachmentList({
  attachments,
  onRemove,
}: {
  attachments: Attachment[];
  onRemove: (file: Attachment) => void;
}) {
  if (attachments.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5 px-2.5 pt-2">
      {attachments.map((file) => (
        <AttachmentChip
          key={file.id}
          attachment={file}
          onRemove={() => onRemove(file)}
        />
      ))}
    </div>
  );
}

export function MonoComposerToolbar({
  t,
  disabled,
  onAttach,
  emojiButton,
  emojiOpen,
  onToggleEmoji,
  onInsertEmoji,
  onDismissEmoji,
  tools,
  controls,
}: ToolbarProps) {
  return (
    // The right inset matches the box's border and padding, so the last
    // control lines up under send. A container, so the tools and controls
    // passed in can compact themselves when the chat is narrow.
    <div className="@container flex min-w-0 items-center gap-0.5 pt-1 pl-1 pr-1.5">
      <MonoComposerAttachButton
        t={t}
        disabled={disabled}
        onClick={onAttach}
        className={TOOL_BUTTON}
        tool
      />
      <button
        ref={emojiButton}
        type="button"
        title={t("mono.composer.emoji")}
        aria-label={t("mono.composer.add_emoji")}
        aria-expanded={emojiOpen}
        disabled={disabled}
        onClick={onToggleEmoji}
        className={`${TOOL_BUTTON} ${emojiOpen ? "bg-content/8 text-content" : ""}`}
      >
        <SmilePlus aria-hidden className="size-3.25" strokeWidth={2} />
      </button>
      {emojiOpen ? (
        <Suspense fallback={null}>
          <EmojiPickerPopover
            anchor={emojiButton}
            onPick={onInsertEmoji}
            onDismiss={onDismissEmoji}
          />
        </Suspense>
      ) : null}
      {tools}
      <div className="ml-auto flex min-w-0 items-center gap-1">{controls}</div>
    </div>
  );
}
