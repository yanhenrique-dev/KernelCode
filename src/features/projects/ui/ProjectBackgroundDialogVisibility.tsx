import { useLocale } from "../../../shared/lib/locale";
import {
  CHAT_BACKGROUND_OPACITY_MAX,
  CHAT_BACKGROUND_OPACITY_MIN,
  type ChatBackgroundScope,
} from "../../settings/model/appearance";
import { ProjectBackgroundRow } from "./ProjectBackgroundDialogRow";

type Props = {
  scope: ChatBackgroundScope;
  emptyOpacity: number;
  sessionOpacity: number;
  onScopeChange: (scope: ChatBackgroundScope) => void;
  onOpacityChange: (kind: "empty" | "session", percent: number) => void;
};

/** Where the background shows and how visible it is in each chat state. */
export function ProjectBackgroundDialogVisibility({
  scope,
  emptyOpacity,
  sessionOpacity,
  onScopeChange,
  onOpacityChange,
}: Props) {
  const { t } = useLocale();

  return (
    <>
      <ProjectBackgroundRow label={t("project.bg.show_on")}>
        <div
          role="radiogroup"
          aria-label={t("project.bg.show_label")}
          className="grid w-44 grid-cols-2 gap-0.5 rounded-md border border-content/10 p-0.5 text-[12px]"
        >
          {[
            {
              value: "empty" as const,
              label: t("project.bg.empty_only"),
            },
            { value: "all" as const, label: t("project.bg.all") },
          ].map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={scope === option.value}
              onClick={() => onScopeChange(option.value)}
              className={`rounded-[5px] px-1.5 py-1 ${
                scope === option.value
                  ? "bg-selection text-content"
                  : "text-content/50 hover:text-content"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </ProjectBackgroundRow>

      <ProjectBackgroundRow label={t("project.bg.empty_vis")}>
        <div className="flex w-56 items-center gap-3">
          <input
            type="range"
            min={Math.round(CHAT_BACKGROUND_OPACITY_MIN * 100)}
            max={Math.round(CHAT_BACKGROUND_OPACITY_MAX * 100)}
            value={Math.round(emptyOpacity * 100)}
            aria-label={t("project.bg.empty_desc")}
            className="sidebar-opacity-slider min-w-0 flex-1"
            onChange={(event) =>
              onOpacityChange("empty", Number(event.target.value))
            }
          />
          <span className="w-10 shrink-0 text-right text-[12px] tabular-nums text-content">
            {Math.round(emptyOpacity * 100)}%
          </span>
        </div>
      </ProjectBackgroundRow>

      <ProjectBackgroundRow label={t("project.bg.session_vis")}>
        <div className="flex w-56 items-center gap-3">
          <input
            type="range"
            min={Math.round(CHAT_BACKGROUND_OPACITY_MIN * 100)}
            max={Math.round(CHAT_BACKGROUND_OPACITY_MAX * 100)}
            value={Math.round(sessionOpacity * 100)}
            aria-label={t("project.bg.session_desc")}
            className="sidebar-opacity-slider min-w-0 flex-1"
            onChange={(event) =>
              onOpacityChange("session", Number(event.target.value))
            }
          />
          <span className="w-10 shrink-0 text-right text-[12px] tabular-nums text-content">
            {Math.round(sessionOpacity * 100)}%
          </span>
        </div>
      </ProjectBackgroundRow>
    </>
  );
}
