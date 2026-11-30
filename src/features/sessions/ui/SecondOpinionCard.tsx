import { ChevronRight } from "../../../shared/ui/icons";
import { HARNESS_TITLE, type SecondOpinionMeta } from "../model/session";
import { useLocale } from "../../../shared/lib/locale";
import { HarnessIcon } from "./HarnessIcon";

type Props = {
  card: SecondOpinionMeta;
};

export function SecondOpinionCard({ card }: Props) {
  const { t } = useLocale();
  const files =
    card.files != null && card.files > 0
      ? card.files === 1
        ? t("card.files_one", { count: card.files })
        : t("card.files_other", { count: card.files })
      : null;

  return (
    <div className="min-w-0 font-sans">
      <div className="text-[13px] font-medium leading-snug text-content">
        {card.kind === "handoff" ? t("card.handoff.title") : t("card.second.opinion")}
      </div>
      <div className="mt-1 flex min-w-0 items-center gap-1.5 text-[11px] leading-4 text-content/50">
        <HarnessIcon harness={card.from} className="size-3 shrink-0" />
        <span className="truncate">{HARNESS_TITLE[card.from]}</span>
        <ChevronRight aria-hidden
          className="size-3 shrink-0 text-content/35"
          strokeWidth={1.75}
        />
        <HarnessIcon harness={card.to} className="size-3 shrink-0" />
        <span className="truncate">{HARNESS_TITLE[card.to]}</span>
      </div>
      {files ? (
        <div className="mt-1 text-[11px] leading-4 text-content/45">
          {files}
        </div>
      ) : null}
    </div>
  );
}
