import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { Row } from "./controls";

/**
 * The shape every Inbox provider that authenticates with a token shares: a
 * field for the token, a field for the address when the provider lives at its
 * own, a button to connect, and one to disconnect.
 *
 * The providers keep their own state and their own calls; only the form is
 * shared.
 */
type Props = {
  label: string;
  description: string;
  connected: boolean;
  busy: boolean;
  error: string | null;
  token: string;
  onTokenChange: (token: string) => void;
  onSave: () => void;
  onDisconnect: () => void;
  /** The address the provider lives at, for the ones that have one. */
  url?: string;
  onUrlChange?: (url: string) => void;
  urlPlaceholder?: string;
  urlAria?: string;
  tokenPlaceholder: string;
  tokenAria: string;
  connect: string;
  saving: string;
  disconnect: string;
};

export function ProviderConnection({
  label,
  description,
  connected,
  busy,
  error,
  token,
  onTokenChange,
  onSave,
  onDisconnect,
  url,
  onUrlChange,
  urlPlaceholder,
  urlAria,
  tokenPlaceholder,
  tokenAria,
  connect,
  saving,
  disconnect,
}: Props) {
  return (
    <>
      <Row label={label} description={description}>
        {connected ? (
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            {url ? (
              <span className="max-w-56 truncate text-[12px] text-content/50">
                {url}
              </span>
            ) : null}
            <SecondaryButton onClick={onDisconnect} disabled={busy}>
              {disconnect}
            </SecondaryButton>
          </div>
        ) : (
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            {onUrlChange ? (
              <label className="flex h-7 w-52 max-w-full shrink-0 items-center rounded-md border border-content/10 px-2 focus-within:border-content/20">
                <input
                  type="url"
                  value={url ?? ""}
                  onChange={(event) => onUrlChange(event.target.value)}
                  placeholder={urlPlaceholder}
                  aria-label={urlAria}
                  autoComplete="url"
                  spellCheck={false}
                  className="min-w-0 flex-1 bg-transparent text-[12px] text-content outline-none placeholder:text-content/35"
                />
              </label>
            ) : null}
            <label className="flex h-7 w-52 max-w-full shrink-0 items-center rounded-md border border-content/10 px-2 focus-within:border-content/20">
              <input
                type="password"
                value={token}
                onChange={(event) => onTokenChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") onSave();
                }}
                placeholder={tokenPlaceholder}
                aria-label={tokenAria}
                autoComplete="off"
                spellCheck={false}
                className="min-w-0 flex-1 bg-transparent text-[12px] text-content outline-none placeholder:text-content/35"
              />
            </label>
            <SecondaryButton onClick={onSave} disabled={busy || !token.trim()}>
              {busy ? saving : connect}
            </SecondaryButton>
          </div>
        )}
      </Row>
      {error ? (
        <p
          role="alert"
          className="border-b border-content/5 px-4 pb-3 text-[12px] text-red-400/90 last:border-b-0"
        >
          {error}
        </p>
      ) : null}
    </>
  );
}
