import { createPortal } from "react-dom";
import { CircleAlert } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";

type Props = {
  chipHost: HTMLElement;
  open: boolean;
  insetChip: boolean;
  reasons: string[];
  memoryPercent: number | null;
  onOpen: () => void;
};

/** The footer chip is portaled so its host owns layout and stacking. */
export function ResourcePressureChip({
  chipHost,
  open,
  insetChip,
  reasons,
  memoryPercent,
  onOpen,
}: Props) {
  const { t } = useLocale();
  return createPortal(
    <button
      type="button"
      aria-label={t("notice.resource.title")}
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={onOpen}
      title={`${reasons.join(" · ")}${
        memoryPercent != null ? ` · ${memoryPercent}%` : ""
      } · ${t("notice.resource.review_title")}`}
      className={`inline-flex h-5 shrink-0 items-center gap-1.5 whitespace-nowrap ${insetChip ? "rounded-full px-2" : "rounded-md px-1.5"} text-content/55 transition-colors hover:bg-content/8 hover:text-content focus-visible:outline-2 focus-visible:outline-accent ${open ? "bg-content/8 text-content" : ""}`}
    >
      <CircleAlert
        className="size-3.5 shrink-0 text-amber-500 dark:text-amber-400"
        strokeWidth={1.75}
        aria-hidden
      />
      <span>{t("notice.resource.badge")}</span>
    </button>,
    chipHost,
  );
}
