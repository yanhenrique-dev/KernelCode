import { useLocale } from "../../../shared/lib/locale";
import { ChevronRight, Internet, Loader } from "../../../shared/ui/icons";
import {
  CONNECTIONS_BUTTON,
  CONNECTIONS_INPUT,
} from "./connectionsSettingsStyles";

type Props = {
  url: string;
  token: string;
  busy: boolean;
  onUrlChange: (value: string) => void;
  onTokenChange: (value: string) => void;
  onConnect: () => void;
};

/** Connects to an already-running host with its URL and device token. */
export function RemoteUrlConnect({
  url,
  token,
  busy,
  onUrlChange,
  onTokenChange,
  onConnect,
}: Props) {
  const { t } = useLocale();
  return (
    <details className="group/url overflow-hidden rounded-xl border border-stroke bg-content/2 open:bg-content/3">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 text-[12px] text-content/55 outline-none transition-colors hover:bg-selection-subtle hover:text-content focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-content/20 [&::-webkit-details-marker]:hidden">
        <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-stroke bg-content/4 text-content/50">
          <Internet className="size-3.5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-content/75">
            {t("conn.by_url_title")}
          </span>
          <span className="mt-0.5 block text-[11px] text-content/40">
            {t("conn.by_url_desc")}
          </span>
        </span>
        <span className="hidden rounded-full border border-stroke px-2 py-0.5 text-[10px] font-medium text-content/35 sm:inline-flex">
          {t("conn.by_url_advanced")}
        </span>
        <ChevronRight
          className="size-4 shrink-0 text-content/35 transition-transform duration-150 group-open/url:rotate-90"
          aria-hidden
        />
      </summary>
      <form
        className="grid gap-3 border-t border-stroke px-4 py-4"
        onSubmit={(event) => {
          event.preventDefault();
          onConnect();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <label className="flex flex-col gap-1.5 text-[11px] text-content/55">
            {t("conn.host_url")}
            <input
              required
              disabled={busy}
              className={CONNECTIONS_INPUT}
              value={url}
              onChange={(event) => onUrlChange(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[11px] text-content/55">
            {t("conn.device_token")}
            <input
              required
              disabled={busy}
              type="password"
              autoComplete="off"
              aria-describedby="device-token-note"
              placeholder="••••••••"
              className={CONNECTIONS_INPUT}
              value={token}
              onChange={(event) => onTokenChange(event.target.value)}
            />
          </label>
        </div>
        <p
          id="device-token-note"
          className="text-[11px] leading-relaxed text-content/40"
        >
          {t("conn.token_note")}
        </p>
        <button
          className={`${CONNECTIONS_BUTTON} flex items-center gap-2 self-start`}
          disabled={busy}
        >
          {busy ? (
            <Loader className="size-3.5 animate-spin" aria-hidden />
          ) : null}
          {t("conn.connect_by_url")}
        </button>
      </form>
    </details>
  );
}
