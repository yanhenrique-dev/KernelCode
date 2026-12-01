import { useTabGroupLogos } from "../hooks/useTabGroupLogos";
import { useProjectAppearance } from "../hooks/useProjectAppearance";
import { basename, projectKey, projectName } from "../../../shared/lib/paths";
import { looksLikeProject } from "../model/recents";
import {
  resolveTabGroupColor,
  resolveTabGroupLabel,
  resolveTabGroupLogo,
  resolveTabGroupMascot,
} from "../../workspace/model/tabGroups";
import { ChevronDown } from "../../../shared/ui/icons";
import { MONO_STATUS_KEYS } from "../../monos/model/mono";
import { MonoRailMascot } from "../../monos/ui/MonoRailMascot";
import { ProjectLogoIcon } from "./ProjectLogoIcon";
import { ProjectMascot } from "./ProjectMascot";
import type { PickerMonos } from "./ProjectPickerTypes";
import { useLocale } from "../../../shared/lib/locale";

type Props = {
  cwd: string;
  busy: boolean;
  mode: "switch" | "move";
  compact: boolean;
  appearance: "ghost" | "filled";
  buttonClassName?: string;
  monos?: PickerMonos;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
};

/** The rail button: the current project or Mono, its icon and the tooltip. */
export function ProjectPickerTrigger({
  cwd,
  busy,
  mode,
  compact,
  appearance,
  buttonClassName,
  monos,
  open,
  onOpen,
  onClose,
}: Props) {
  const { t } = useLocale();
  const { groupLabels, groupColors, groupCustomColors, groupMascots } =
    useProjectAppearance();
  const groupLogos = useTabGroupLogos();
  const inProject = looksLikeProject(cwd);
  const seed = projectName(cwd);
  const key = projectKey(cwd);
  const label = inProject
    ? resolveTabGroupLabel(key, groupLabels, basename(cwd) || seed)
    : t("inbox.detail.choose_project");
  const logoPath = resolveTabGroupLogo(key, groupLogos);
  const color = resolveTabGroupColor(key, groupColors, groupCustomColors, seed);
  const activeMono = monos?.items.find((mono) => mono.id === monos.activeId);
  const action =
    mode === "move"
      ? t("picker.project.move_action")
      : t("picker.project.switch_action");

  return (
    <button
      type="button"
      title={
        compact
          ? undefined
          : activeMono
            ? `${activeMono.name}\n${t(MONO_STATUS_KEYS[activeMono.status ?? "idle"])}`
            : inProject
              ? cwd
              : undefined
      }
      // The compact rail draws its own instant tooltip from these.
      data-rail-tip={
        compact ? (activeMono?.name ?? (inProject ? label : action)) : undefined
      }
      data-rail-tip-detail={
        compact && activeMono
          ? t(MONO_STATUS_KEYS[activeMono.status ?? "idle"])
          : undefined
      }
      aria-label={
        activeMono
          ? t("picker.project.aria_current_mono", {
              action,
              name: activeMono.name,
              status: t(MONO_STATUS_KEYS[activeMono.status ?? "idle"]),
            })
          : inProject
            ? t("picker.project.aria_current", { action, name: label })
            : t("picker.project.aria_note")
      }
      aria-expanded={open}
      aria-haspopup="dialog"
      data-tauri-drag-region="false"
      onClick={() => (open ? onClose() : onOpen())}
      onKeyDown={(event) => {
        if (open) return;
        if (event.key !== "ArrowDown") return;
        event.preventDefault();
        onOpen();
      }}
      className={`flex min-w-0 items-center rounded-md text-[12px] leading-none ${
        compact ? "size-8 justify-center p-0" : "h-6.5 gap-1.5 px-2"
      } ${
        open
          ? "bg-selection text-content"
          : appearance === "filled"
            ? "bg-content/10 text-content hover:bg-content/[0.14]"
            : "text-content/50 hover:bg-content/5 hover:text-content"
      }${buttonClassName ? ` ${buttonClassName}` : ""}`}
    >
      {activeMono ? (
        <MonoRailMascot
          name={activeMono.mascot}
          color={activeMono.color}
          status={activeMono.status}
          className="size-4 shrink-0"
        />
      ) : !inProject ? null : logoPath ? (
        <ProjectLogoIcon
          path={logoPath}
          className={`${compact ? "size-4" : "size-3.5"} shrink-0 rounded-sm`}
          imageClassName={compact ? "size-4" : "size-3.5"}
        />
      ) : (
        <ProjectMascot
          project={seed}
          color={color}
          name={resolveTabGroupMascot(key, groupMascots)}
          // The 8x8 art only reads crisp on multiples of 8px.
          className="size-4 shrink-0"
          active={busy}
        />
      )}
      {compact ? null : (
        <>
          <span className="min-w-0 truncate font-medium text-content/90">
            {activeMono?.name ?? label}
          </span>
          <ChevronDown
            aria-hidden
            className={`size-3 shrink-0 text-content/45 transition-transform ${
              open ? "rotate-180" : ""
            }`}
            strokeWidth={1.75}
          />
        </>
      )}
    </button>
  );
}
