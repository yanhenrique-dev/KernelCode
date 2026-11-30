import { ArrowUp, Square } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";

export function ComposerAction({
  busy,
  disabled = false,
  hasValue,
  allowBusySubmit = true,
  label,
  onSend,
  onStop,
}: {
  busy: boolean;
  disabled?: boolean;
  hasValue: boolean;
  allowBusySubmit?: boolean;
  label?: string;
  onSend: () => void;
  onStop?: () => void;
}) {
  const { t } = useLocale();
  const sendLabel = label ?? t("composer.send");
  if (disabled) {
    return (
      <button
        type="button"
        title={sendLabel}
        aria-label={sendLabel}
        disabled
        className="composer-send primary-action grid size-6.5 place-items-center rounded-md disabled:cursor-default"
      >
        <ArrowUp aria-hidden className="size-3.5" strokeWidth={2.25} />
      </button>
    );
  }
  if (busy) {
    return hasValue && allowBusySubmit ? (
      <button
        type="button"
        title={sendLabel}
        aria-label={sendLabel}
        onClick={onSend}
        className="composer-send primary-action grid size-6.5 place-items-center rounded-md"
      >
        <ArrowUp aria-hidden className="size-3.5" strokeWidth={2.25} />
      </button>
    ) : (
      <button
        type="button"
        title={t("composer.stop")}
        aria-label={t("composer.stop")}
        onClick={onStop}
        className="grid size-6.5 place-items-center rounded-md bg-white text-black hover:bg-white/90"
      >
        <Square aria-hidden className="size-2.5 fill-current" strokeWidth={0} />
      </button>
    );
  }

  return (
    <button
      type="button"
      title={sendLabel}
      aria-label={sendLabel}
      disabled={!hasValue}
      onClick={onSend}
      className="composer-send primary-action grid size-6.5 place-items-center rounded-md disabled:cursor-default"
    >
      <ArrowUp aria-hidden className="size-3.5" strokeWidth={2.25} />
    </button>
  );
}
