import { useLocale } from "../../../shared/lib/locale";

type Props = {
  onBackToLatest?: () => void;
  loadEarlierOnScroll: boolean;
  loadingEarlier: boolean;
  loadEarlierError: boolean;
  showEarlier: boolean;
  onLoadEarlier: () => void;
};

/** Lead controls above the turn list: return to the live end or page history. */
export function TranscriptLead({
  onBackToLatest,
  loadEarlierOnScroll,
  loadingEarlier,
  loadEarlierError,
  showEarlier,
  onLoadEarlier,
}: Props) {
  const { t } = useLocale();
  return (
    <>
      {onBackToLatest ? (
        <div className="flex justify-center px-4 py-2">
          <button
            type="button"
            className="text-content/60 hover:text-content"
            onClick={onBackToLatest}
          >
            {t("transcript.back_to_latest")}
          </button>
        </div>
      ) : null}
      {loadEarlierOnScroll && (loadingEarlier || loadEarlierError) ? (
        <div
          role="status"
          className="pointer-events-none sticky top-0 z-10 h-0 text-center font-sans text-[12px] text-content/60"
        >
          <span className="inline-block rounded-md bg-background-base px-2.5 py-1.5">
            {loadingEarlier
              ? t("transcript.load_earlier.loading")
              : t("transcript.load_earlier.retry_hint")}
          </span>
        </div>
      ) : null}
      {showEarlier ? (
        <div className="flex justify-center px-4 py-3">
          <button
            type="button"
            className="rounded-md bg-content/8 px-2.5 py-1.5 font-sans text-[12px] text-content/60 hover:bg-content/12 hover:text-content"
            onClick={onLoadEarlier}
            disabled={loadingEarlier}
          >
            {loadingEarlier
              ? t("transcript.load_earlier.loading")
              : loadEarlierError
                ? t("transcript.load_earlier.retry_hint")
                : t("transcript.load_earlier.label")}
          </button>
        </div>
      ) : null}
    </>
  );
}
