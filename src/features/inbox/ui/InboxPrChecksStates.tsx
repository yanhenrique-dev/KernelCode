import { useLocale } from "../../../shared/lib/locale";
import {
  LoaderCircle,
  RefreshCw,
} from "../../../shared/ui/icons";

export function InboxPrChecksLoading() {
  return (
    <div className="flex justify-center py-10 text-content/40">
      <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" strokeWidth={1.75} />
    </div>
  );
}

export function InboxPrChecksLoadError({
  error,
  onRefresh,
}: {
  error: string;
  onRefresh: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className="flex flex-col items-start gap-2" data-inbox-pr-checks>
      <p role="alert" className="text-[13px] text-content/50">
        {error}
      </p>
      <button
        type="button"
        title={t("checks.reload_title")}
        aria-label={t("checks.reload_title")}
        onClick={onRefresh}
        className="inline-flex h-7 items-center gap-1.5 rounded-md border border-content/15 px-3 text-[12px] text-content/80 hover:bg-content/5"
      >
        <RefreshCw className="size-3.5" strokeWidth={1.75} />
        {t("queue.retry")}
      </button>
    </div>
  );
}

export function InboxPrChecksStaleNotice() {
  const { t } = useLocale();
  return (
    <p role="status" className="px-2 text-[12px] text-content/55">
      {t("checks.stale")}
    </p>
  );
}

export function InboxPrChecksEmpty() {
  const { t } = useLocale();
  return (
    <p className="text-[13px] text-content/45">
      {t("inbox.checks.none_reported")}
    </p>
  );
}
