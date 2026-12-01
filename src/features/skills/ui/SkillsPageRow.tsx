import { Switch } from "../../../shared/ui/Switch";
import type { Translate } from "../../../shared/lib/locale";
import { Copy, Eye, FolderOpen } from "../../../shared/ui/icons";
import type { DiscoveredSkill } from "../../../platform/tauri/fs";
import { useLocale } from "../../../shared/lib/locale";

function sourceLabel(
  source: DiscoveredSkill["source"],
  tr: Translate,
): string {
  const keys = {
    agents: "settings.skills.source.agents",
    opencode: "settings.skills.source.opencode",
    claude: "settings.skills.source.claude",
    kernelcode: "settings.skills.source.kernelcode",
  } as const;
  return tr(keys[source] ?? "settings.skills.source.kernelcode");
}

/** One catalog row: name, scope, source, visibility, path and its actions. */
export function SkillsPageRow({
  skill,
  disabled,
  selected,
  previewOpen,
  previewId,
  registerPreviewButton,
  onPreview,
  onToggle,
  onCopyPath,
  onReveal,
}: {
  skill: DiscoveredSkill;
  disabled: boolean;
  selected: boolean;
  previewOpen: boolean;
  previewId: string;
  registerPreviewButton: (
    key: string,
  ) => (button: HTMLButtonElement | null) => void;
  onPreview: (skill: DiscoveredSkill, trigger: "name" | "icon") => void;
  onToggle: (path: string, enabled: boolean) => void;
  onCopyPath: (path: string) => void;
  onReveal: (path: string) => void;
}) {
  const { t } = useLocale();
  return (
    <div
      role="listitem"
      className={`border-b border-content/5 px-3 py-2 last:border-b-0 ${selected ? "bg-content/5" : ""} ${
        disabled ? "opacity-50" : ""
      }`}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="mr-auto min-w-0 truncate rounded text-left font-sans text-[12px] text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          title={t("settings.skills.preview_of", {
            name: skill.name,
          })}
          ref={registerPreviewButton(`name:${skill.path}`)}
          aria-controls={previewOpen ? previewId : undefined}
          aria-expanded={selected}
          onClick={() => onPreview(skill, "name")}
        >
          {skill.name}
        </button>
        <span className="shrink-0 rounded-full bg-content/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-content/60">
          {skill.scope === "user"
            ? t("settings.skills.scope.personal")
            : skill.scope === "builtin"
              ? t("settings.skills.source.kernelcode")
              : t("settings.skills.scope.project")}
        </span>
        <span
          className="w-[5.5rem] shrink-0 truncate text-right font-sans text-[11px] text-content/40"
          title={sourceLabel(skill.source, t)}
        >
          {t("settings.skills.source.via", {
            source: sourceLabel(skill.source, t),
          })}
        </span>
        <Switch
          label={t("settings.skills.include_catalog_aria", {
            name: skill.name,
          })}
          on={!disabled}
          onChange={() => onToggle(skill.path, disabled)}
        />
      </div>
      {skill.description ? (
        <p
          className="mt-0.5 truncate text-[12px] text-content/55"
          title={skill.description}
        >
          {skill.description}
        </p>
      ) : null}
      <div className="mt-0.5 flex items-center gap-1">
        <p
          className="min-w-0 flex-1 truncate font-sans text-[11px] text-content/35"
          title={skill.path}
        >
          {skill.path}
        </p>
        <button
          type="button"
          aria-label={t("settings.skills.hub.local.preview_of", {
            name: skill.name,
          })}
          title={t("settings.skills.hub.local.preview")}
          ref={registerPreviewButton(`icon:${skill.path}`)}
          aria-controls={previewOpen ? previewId : undefined}
          aria-expanded={selected}
          onClick={() => onPreview(skill, "icon")}
          className="grid size-5 shrink-0 place-items-center rounded text-content/40 hover:bg-content/10 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Eye className="size-3" strokeWidth={1.75} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={t("settings.skills.copy_path_aria", {
            name: skill.name,
          })}
          title={t("settings.skills.copy_path")}
          onClick={() => onCopyPath(skill.path)}
          className="grid size-5 shrink-0 place-items-center rounded text-content/40 hover:bg-content/10 hover:text-content focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
        >
          <Copy className="size-3" strokeWidth={1.75} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={t("settings.skills.reveal_aria", {
            name: skill.name,
          })}
          title={t("settings.skills.reveal_title")}
          onClick={() => onReveal(skill.path)}
          className="grid size-5 shrink-0 place-items-center rounded text-content/40 hover:bg-content/10 hover:text-content focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
        >
          <FolderOpen className="size-3" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
