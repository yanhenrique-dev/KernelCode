import { useRef, useState } from "react";
import {
  ChevronDown,
  CircleDot,
  Pause,
  Play,
  Trash2,
} from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { Popover } from "../../../shared/ui/Popover";
import { MODE_COMMAND_STYLES } from "./modeCommands";
import { GOAL_COMMAND_NAME } from "../model/goalCommand";

/**
 * The `/goal` mode pill. It looks like the Plan and Operator pills, and
 * clicking it opens the four things the command accepts instead of turning the
 * mode off. Picking an action writes the command into the draft, so an
 * objective can be typed and the subcommands are sent when you choose.
 *
 * The server owns the command and its subcommands; this only prepares the text.
 */
export function GoalPill({ onCommand }: { onCommand: (arg: string) => void }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);
  const style = MODE_COMMAND_STYLES[GOAL_COMMAND_NAME];
  if (!style?.pill) return null;
  const { Icon, pill } = style;

  const items = [
    {
      arg: "",
      Icon: CircleDot,
      label: t("composer.goal_objective"),
      description: t("composer.goal_objective_desc"),
      iconClassName: "text-skill",
    },
    {
      arg: "pause",
      Icon: Pause,
      label: t("composer.goal_pause"),
      description: t("composer.goal_pause_desc"),
      iconClassName: "text-yellow-300/80",
    },
    {
      arg: "resume",
      Icon: Play,
      label: t("composer.goal_resume"),
      description: t("composer.goal_resume_desc"),
      iconClassName: "text-accent",
    },
    {
      arg: "clear",
      Icon: Trash2,
      label: t("composer.goal_clear"),
      description: t("composer.goal_clear_desc"),
      iconClassName: "text-content/50",
    },
  ];

  return (
    <div ref={anchorRef} className="relative shrink-0">
      <button
        type="button"
        title={t("composer.goal_title")}
        aria-label={t("composer.goal_title")}
        aria-haspopup="menu"
        aria-expanded={open}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen((value) => !value)}
        className={`flex h-6.5 shrink-0 items-center gap-1 rounded-md px-1.5 text-[11px] ${pill.className} ${
          open ? "ring-1 ring-content/25" : ""
        }`}
      >
        <Icon aria-hidden className="size-3.5" />
        <span className="composer-mode-shimmer">{t(pill.label)}</span>
        <ChevronDown
          aria-hidden
          className={`size-3 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      <Popover
        open={open}
        anchor={anchorRef}
        side="top"
        align="start"
        width={250}
        onDismiss={() => setOpen(false)}
        data-composer-goal
        className="p-1.5"
      >
        <p className="px-2 pb-1 pt-0.5 text-[10px] font-medium uppercase tracking-wide text-content/40">
          {t("composer.goal_title")}
        </p>
        {items.map(({ arg, Icon: ItemIcon, label, description, iconClassName }) => (
          <button
            key={arg || "objective"}
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              setOpen(false);
              onCommand(arg);
            }}
            className="flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left text-content hover:bg-content/10"
          >
            <ItemIcon
              aria-hidden
              className={`mt-0.5 size-4 shrink-0 ${iconClassName}`}
            />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px]">{label}</span>
              <span className="block truncate whitespace-nowrap text-[11px] leading-4 text-content/45">
                {description}
              </span>
            </span>
          </button>
        ))}
      </Popover>
    </div>
  );
}
