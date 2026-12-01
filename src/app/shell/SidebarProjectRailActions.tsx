import {
  MONO_STATUS_KEYS,
  type MonoStatus,
} from "../../features/monos/model/mono";
import { MonoRailMascot } from "../../features/monos/ui/MonoRailMascot";
import { useLocale } from "../../shared/lib/locale";
import type { IconComponent } from "../../shared/ui/icons";
import { unreadBadge, unreadLabel } from "./MonoRailSection";

export function CompactRailMono({
  name,
  mascot,
  color,
  status,
  active,
  unseen,
  onClick,
}: {
  name: string;
  mascot: string;
  color: string;
  status: MonoStatus;
  active: boolean;
  /** Replies the user has not read. */
  unseen: number;
  onClick: () => void;
}) {
  const { t } = useLocale();
  const label = `${name}, ${t(MONO_STATUS_KEYS[status])}`;
  return (
    <button
      type="button"
      data-rail-tip={name}
      data-rail-tip-detail={
        unseen
          ? `${t(MONO_STATUS_KEYS[status])} · ${unreadLabel(unseen, t)}`
          : t(MONO_STATUS_KEYS[status])
      }
      aria-label={unseen ? `${label}, ${unreadLabel(unseen, t)}` : label}
      aria-current={active ? "true" : undefined}
      data-compact-rail-mono
      onClick={onClick}
      className={`relative grid size-8 shrink-0 place-items-center rounded-md active:scale-[0.97] ${
        active
          ? "bg-selection"
          : "opacity-65 hover:bg-content/10 hover:opacity-100"
      }`}
    >
      <MonoRailMascot name={mascot} color={color} status={status} />
      {unseen ? (
        <span
          aria-hidden
          data-mono-unread={unseen}
          className="absolute -right-0.5 -top-0.5 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-background-base px-0.5 text-[9px] font-medium tabular-nums leading-none text-content/80 ring-1 ring-content/15"
        >
          {unreadBadge(unseen)}
        </span>
      ) : null}
    </button>
  );
}

export function CompactRailAction({
  label,
  shortcut,
  tooltip = true,
  tipLabel = label,
  diff,
  icon: Icon,
  tab = false,
  active = false,
  dot = false,
  onClick,
  onOpenContextMenu,
}: {
  label: string;
  shortcut?: string;
  tooltip?: boolean;
  /** The tooltip's name, when the accessible label carries more. */
  tipLabel?: string;
  /** Colored +n -n beside the tooltip's name. */
  diff?: { additions: number; deletions: number };
  icon: IconComponent;
  tab?: boolean;
  active?: boolean;
  dot?: boolean;
  onClick?: () => void;
  onOpenContextMenu?: (x: number, y: number) => void;
}) {
  return (
    <button
      type="button"
      role={tab ? "tab" : undefined}
      data-rail-tip={tooltip ? tipLabel : undefined}
      data-rail-tip-detail={tooltip ? shortcut : undefined}
      data-rail-tip-additions={
        tooltip && diff?.additions ? diff.additions : undefined
      }
      data-rail-tip-deletions={
        tooltip && diff?.deletions ? diff.deletions : undefined
      }
      aria-label={shortcut ? `${label} (${shortcut})` : label}
      aria-selected={tab ? active : undefined}
      aria-pressed={tab ? undefined : active}
      disabled={!onClick}
      onClick={onClick}
      onContextMenu={
        onOpenContextMenu
          ? (event) => {
              event.preventDefault();
              event.stopPropagation();
              event.currentTarget.focus();
              onOpenContextMenu(event.clientX, event.clientY);
            }
          : undefined
      }
      onKeyDown={
        onOpenContextMenu
          ? (event) => {
              if (
                event.key !== "ContextMenu" &&
                !(event.shiftKey && event.key === "F10")
              )
                return;
              event.preventDefault();
              event.stopPropagation();
              event.currentTarget.focus();
              const rect = event.currentTarget.getBoundingClientRect();
              onOpenContextMenu(rect.right, rect.top);
            }
          : undefined
      }
      className={`relative grid size-8 shrink-0 place-items-center rounded-md active:scale-[0.97] ${
        active
          ? "bg-selection text-content"
          : "text-content/50 hover:bg-content/10 hover:text-content"
      } disabled:cursor-default disabled:opacity-35`}
    >
      <Icon
        className={`size-4 ${dot ? "compact-rail-icon-with-dot" : ""}`}
        strokeWidth={1.75}
      />
      {dot ? (
        <span
          aria-hidden
          className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-accent"
        />
      ) : null}
    </button>
  );
}
