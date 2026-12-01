import { HarnessIcon } from "../../sessions/ui/HarnessIcon";
import { useLocale } from "../../../shared/lib/locale";
import {
  PROVIDER_LABEL,
  scopeLabel,
  STATUS_DOT,
  STATUS_KEY,
  transportLabel,
  type ServerRow,
} from "./McpSettingsFormat";

/** Error, loading, empty and row states for the discovered server list. */
export function McpSettingsServerList({
  servers,
  loading,
  busy,
  error,
  onSignIn,
  onShowConfig,
}: {
  servers: ServerRow[];
  loading: boolean;
  busy: boolean;
  error: string;
  onSignIn: (server: ServerRow) => void;
  onShowConfig: (server: ServerRow) => void;
}) {
  const { t } = useLocale();
  return (
    <>
      {error ? (
        <p
          role="alert"
          className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-400"
        >
          {error}
        </p>
      ) : null}
      {loading ? (
        <p role="status" className="text-sm text-content/55">
          {t("settings.mcp.loading")}
        </p>
      ) : servers.length === 0 ? (
        <p className="text-sm text-content/55">
          {t("settings.mcp.empty")}
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-content/10 bg-content/3">
          {servers.map((server) => (
            <McpSettingsServerRow
              key={`${server.scope}:${server.configPath}:${server.name}`}
              server={server}
              busy={busy}
              onSignIn={() => onSignIn(server)}
              onShowConfig={() => onShowConfig(server)}
            />
          ))}
        </div>
      )}
    </>
  );
}

function McpSettingsServerRow({
  server,
  busy,
  onSignIn,
  onShowConfig,
}: {
  server: ServerRow;
  busy: boolean;
  onSignIn: () => void;
  onShowConfig: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-content/5 px-4 py-3.5 last:border-b-0">
      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-content/[0.05] ring-1 ring-inset ring-content/[0.06]">
        <HarnessIcon harness="opencode" className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-content">
          {server.name}
        </div>
        <div className="mt-1 flex items-center gap-1.5 text-[12px] leading-relaxed text-content/45">
          <span>
            {PROVIDER_LABEL} · {scopeLabel(server.scope, t)} ·{" "}
          </span>
          <span>{transportLabel(server.transport, t)} · </span>
          {STATUS_DOT[server.status] ? (
            <span
              aria-hidden
              className={`size-1.5 shrink-0 rounded-full ${STATUS_DOT[server.status]}`}
            />
          ) : null}
          <span>
            {STATUS_KEY[server.status]
              ? t(STATUS_KEY[server.status])
              : server.status}
          </span>
        </div>
        {server.error ? (
          <div className="mt-0.5 font-mono text-[11px] leading-relaxed text-red-400/80">
            {server.error}
          </div>
        ) : null}
        {server.configPath ? (
          <div
            className="truncate text-[11px] text-content/35"
            title={server.configPath}
          >
            {server.configPath}
          </div>
        ) : null}
      </div>
      {server.transport &&
      !["stdio", "local", "ws"].includes(server.transport) ? (
        <button
          type="button"
          disabled={busy}
          onClick={onSignIn}
          className="rounded-md border border-stroke px-2 py-1 text-xs hover:bg-content/5 disabled:opacity-50"
        >
          {t("settings.mcp.sign_in")}
        </button>
      ) : (
        <button
          type="button"
          onClick={onShowConfig}
          className="rounded-md border border-stroke px-2 py-1 text-xs hover:bg-content/5"
        >
          {t("settings.mcp.show_config")}
        </button>
      )}
    </div>
  );
}
