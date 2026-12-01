import type {
  ClipboardEvent,
  KeyboardEvent,
  RefObject,
} from "react";
import type { Translate } from "../../../shared/lib/locale";
import { ArrowUp, Plus } from "../../../shared/ui/icons";

const INPUT_COLUMNS = "grid-cols-[1.625rem_minmax(0,1fr)_1.625rem]";
const FIELD_CLASSES =
  "scrollbar-none block min-w-0 w-full resize-none bg-transparent py-1 text-[13px] leading-4.5 text-content outline-none placeholder:text-content/35";

export type MonoComposerFieldProps = {
  t: Translate;
  name: string;
  field: RefObject<HTMLTextAreaElement | null>;
  text: string;
  autocorrect: boolean;
  disabled: boolean;
  onFocus?: () => void;
  onChange: (value: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onPaste: (event: ClipboardEvent<HTMLTextAreaElement>) => void;
};

type ControlProps = MonoComposerFieldProps & {
  ready: boolean;
  pendingReads: number;
};

type InlineControlProps = ControlProps & {
  inlineMeasure: RefObject<HTMLTextAreaElement | null>;
  stacked: boolean;
  onAttach: () => void;
};

type PlainControlProps = ControlProps;

export function MonoComposerInlineControls({
  stacked,
  inlineMeasure,
  onAttach,
  ready,
  pendingReads,
  ...fieldProps
}: InlineControlProps) {
  return (
    <div
      data-layout={stacked ? "multiline" : "inline"}
      className={`relative grid min-h-9 ${INPUT_COLUMNS} items-center gap-x-1.5 p-1 ${stacked ? "gap-y-1" : ""}`}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none invisible absolute inset-x-1 top-1 grid ${INPUT_COLUMNS} gap-x-1.5`}
      >
        <textarea
          ref={inlineMeasure}
          tabIndex={-1}
          readOnly
          rows={1}
          value={fieldProps.text}
          className={`${FIELD_CLASSES} col-start-2 h-0 overflow-hidden`}
        />
      </div>
      <MonoComposerAttachButton
        t={fieldProps.t}
        disabled={fieldProps.disabled}
        onClick={onAttach}
        className={`col-start-1 grid size-6.5 place-items-center rounded-md bg-content/8 text-content/55 hover:bg-content/12 hover:text-content ${stacked ? "row-start-2" : "row-start-1"}`}
      />
      <Field
        {...fieldProps}
        className={`row-start-1 ${stacked ? "col-span-3 col-start-1 px-1.5" : "col-start-2"}`}
      />
      <SendButton
        t={fieldProps.t}
        ready={ready}
        pendingReads={pendingReads}
        className={`col-start-3 ${stacked ? "row-start-2" : "row-start-1"}`}
      />
    </div>
  );
}

export function MonoComposerPlainControls({
  ready,
  pendingReads,
  ...fieldProps
}: PlainControlProps) {
  return (
    // Even padding centers send beside one line, and keeps it at the
    // bottom as the text grows.
    <div className="flex items-end gap-1.5 p-1.25">
      <Field {...fieldProps} className="flex-1 self-center px-1.5" />
      <SendButton
        t={fieldProps.t}
        ready={ready}
        pendingReads={pendingReads}
        className="shrink-0"
      />
    </div>
  );
}

// `tool` sizes the plus to match the emoji face beside it: its cross fills
// 14 of the glyph's 24 units against the face's 21, so it is drawn larger,
// with a thinner stroke so both lines render about 1px wide.
export function MonoComposerAttachButton({
  t,
  disabled,
  onClick,
  className,
  tool = false,
}: {
  t: Translate;
  disabled: boolean;
  onClick: () => void;
  className: string;
  tool?: boolean;
}) {
  return (
    <button
      type="button"
      title={t("mono.composer.attach")}
      aria-label={t("mono.composer.attach")}
      disabled={disabled}
      onClick={onClick}
      className={className}
    >
      <Plus
        aria-hidden
        className={tool ? "size-4.25" : "size-3.5"}
        strokeWidth={tool ? 1.5 : 1.75}
      />
    </button>
  );
}

function Field({
  t,
  name,
  field,
  text,
  autocorrect,
  disabled,
  onFocus,
  onChange,
  onKeyDown,
  onPaste,
  className,
}: MonoComposerFieldProps & { className: string }) {
  return (
    <textarea
      ref={field}
      rows={1}
      aria-label={t("mono.composer.message", { name })}
      placeholder={t("mono.composer.message", { name })}
      spellCheck={autocorrect}
      autoCorrect={autocorrect ? "on" : "off"}
      disabled={disabled}
      value={text}
      onFocus={onFocus}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      className={`${FIELD_CLASSES} ${className}`}
    />
  );
}

function SendButton({
  t,
  ready,
  pendingReads,
  className,
}: {
  t: Translate;
  ready: boolean;
  pendingReads: number;
  className: string;
}) {
  return (
    <button
      type="submit"
      aria-label={t("composer.send")}
      title={pendingReads ? t("mono.composer.reading") : t("composer.send")}
      disabled={!ready}
      className={`primary-action grid size-6.5 place-items-center rounded-md transition-[background-color,color,transform] duration-150 active:scale-90 disabled:cursor-default ${className}`}
    >
      <ArrowUp aria-hidden className="size-3.5" strokeWidth={2} />
    </button>
  );
}
