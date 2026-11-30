import type {
  ClipboardEvent,
  CSSProperties,
  KeyboardEvent,
  RefObject,
} from "react";
import type { ProjectFile } from "../../../platform/tauri/fs";
import type { McpTag } from "../model/mcpPicker";
import type { ModeCommandToken } from "./modeCommands";
import { ComposerHighlight } from "./ComposerHighlight";

type Props = {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  highlightRef: RefObject<HTMLDivElement | null>;
  draft: string;
  mode: ModeCommandToken | null;
  names: ReadonlySet<string>;
  mentions: ReadonlyMap<string, ProjectFile>;
  mcpTags: McpTag[];
  modeIndent: CSSProperties["textIndent"];
  fieldPadding: string;
  navigationEmpty: boolean;
  workspaceBarOutside: boolean;
  autocorrect: boolean;
  mountDraft?: string;
  placeholder: string;
  inputAriaLabel?: string;
  disabled: boolean;
  onFocus: () => void;
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  onPaste: (e: ClipboardEvent<HTMLTextAreaElement>) => void;
  onScroll: (el: HTMLTextAreaElement) => void;
  onTokens: (el: HTMLTextAreaElement) => void;
  onInput: (el: HTMLTextAreaElement) => void;
};

/** The highlighted textarea and the mirror that paints skill, mention and MCP runs. */
export function ComposerField({
  textareaRef,
  highlightRef,
  draft,
  mode,
  names,
  mentions,
  mcpTags,
  modeIndent,
  fieldPadding,
  navigationEmpty,
  workspaceBarOutside,
  autocorrect,
  mountDraft,
  placeholder,
  inputAriaLabel,
  disabled,
  onFocus,
  onKeyDown,
  onPaste,
  onScroll,
  onTokens,
  onInput,
}: Props) {
  return (
    <div className="relative">
      <div
        ref={highlightRef}
        aria-hidden
        style={{ textIndent: modeIndent }}
        className={`composer-highlight pointer-events-none absolute inset-0 max-h-40 overflow-hidden whitespace-pre-wrap wrap-break-word px-3 text-sm leading-5.5 text-content font-sans ${fieldPadding}`}
      >
        <ComposerHighlight
          text={draft}
          mode={mode}
          names={names}
          mentions={mentions}
          mcpTags={mcpTags}
        />
      </div>
      <textarea
        ref={textareaRef}
        data-composer-empty={navigationEmpty ? "true" : undefined}
        style={{ textIndent: modeIndent }}
        rows={workspaceBarOutside ? 2 : 1}
        spellCheck={autocorrect}
        autoCorrect={autocorrect ? "on" : "off"}
        defaultValue={mountDraft}
        placeholder={placeholder}
        aria-label={inputAriaLabel}
        disabled={disabled}
        className={`composer-field scrollbar-none relative max-h-40 w-full resize-none overflow-x-hidden whitespace-pre-wrap wrap-break-word bg-transparent px-3 text-sm leading-5.5 outline-none placeholder:overflow-hidden placeholder:text-ellipsis placeholder:whitespace-nowrap font-sans ${fieldPadding}`}
        onFocus={onFocus}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onScroll={(e) => onScroll(e.currentTarget)}
        onClick={(e) => onTokens(e.currentTarget)}
        onKeyUp={(e) => onTokens(e.currentTarget)}
        onSelect={(e) => onTokens(e.currentTarget)}
        onInput={(e) => onInput(e.currentTarget)}
      />
    </div>
  );
}
