import type { RefObject } from "react";
import { X } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import type { DiscoveredSkill } from "../../../platform/tauri/fs";
import {
  MarkdownModeToggle,
  type MarkdownViewMode,
} from "../../sessions/ui/MarkdownModeToggle";
import { MarkdownSource } from "../../sessions/ui/AgentMarkdown";
import { SkillDocumentPreview } from "./SkillDocumentPreview";

/** The inline SKILL.md preview, rendered beside the catalog. */
export function SkillsPagePreview({
  skill,
  previewId,
  text,
  error,
  mode,
  onModeChange,
  closeRef,
  onClose,
}: {
  skill: DiscoveredSkill;
  previewId: string;
  text: string | null;
  error: string | null;
  mode: MarkdownViewMode;
  onModeChange: (mode: MarkdownViewMode) => void;
  closeRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const { t } = useLocale();
  return (
    <aside
      id={previewId}
      aria-label={t("settings.skills.preview_aria")}
      className="flex min-h-0 min-w-0 flex-1 flex-col border-t border-stroke @3xl/skills:max-w-[720px] @3xl/skills:border-t-0 @3xl/skills:border-l"
    >
      <header className="flex shrink-0 items-start gap-2 px-4 pt-4 pb-2">
        <h2 className="min-w-0 flex-1 break-words text-[16px] font-semibold text-content">
          {skill.name}
        </h2>
        <button
          ref={closeRef}
          type="button"
          aria-label={t("settings.skills.preview_close")}
          title={t("settings.skills.preview_close_title")}
          onClick={onClose}
          className="grid size-6 shrink-0 place-items-center rounded-md text-content/45 hover:bg-content/10 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <X className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </header>
      <div className="shrink-0 space-y-3 border-b border-stroke px-4 pt-1 pb-3">
        <p className="select-text break-all text-[11px] text-content/50">
          {skill.path}
        </p>
        <div className="flex justify-end">
          <MarkdownModeToggle mode={mode} onChange={onModeChange} />
        </div>
      </div>
      <div
        key={skill.path}
        className="min-h-0 min-w-0 flex-1 select-text"
      >
        {error ? (
          <p
            role="alert"
            className="break-words px-4 py-5 text-[12px] text-red-400"
          >
            {error}
          </p>
        ) : text === null ? (
          <p role="status" className="px-4 py-5 text-[12px] text-content/50">
            {t("settings.skills.loading_one")}
          </p>
        ) : mode === "preview" ? (
          <SkillDocumentPreview text={text} />
        ) : (
          <MarkdownSource text={text} />
        )}
      </div>
    </aside>
  );
}
