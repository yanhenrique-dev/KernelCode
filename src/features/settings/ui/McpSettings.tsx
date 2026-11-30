import { invoke } from "../../../platform/tauri/invoke";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { revealPath } from "../../../platform/tauri/fs";
import { HarnessIcon } from "../../sessions/ui/HarnessIcon";
import { SearchableProjectPicker } from "../../projects/ui/SearchableProjectPicker";
import type { RecentProject } from "../../projects/model/recents";
import {
  Modal,
  ModalBody,
  ModalError,
  ModalFooter,
  modalButtonGhost,
  modalButtonPrimary,
  modalInput,
} from "../../../shared/ui/Modal";
import { Popover } from "../../../shared/ui/Popover";
import { LAYER } from "../../../shared/lib/layers";
import {
  Check,
  ChevronDown,
  Plus,
  RefreshCw,
} from "../../../shared/ui/icons";
import { useLocale, type Translate } from "../../../shared/lib/locale";
import type { LocaleKey } from "../../../shared/lib/localeStrings";
import { MCP_PROVIDER_LABELS, type McpConnection } from "../model/mcp";
import {
  getCachedMcpSettings,
  loadMcpSettings,
  subscribeMcpSettings,
  type McpSettingsSnapshot,
} from "../data/mcpSettingsCache";

type Scope = McpConnection["scope"];
type ServerRow = McpConnection & { status: string };

const PROVIDER_LABEL = MCP_PROVIDER_LABELS.opencode;
const SCOPES: Scope[] = ["project", "user"];

const STATUS_KEY: Record<string, LocaleKey> = {
  Configured: "settings.mcp.status.configured",
  Disabled: "settings.mcp.status.disabled",
  Invalid: "settings.mcp.status.invalid",
  Connected: "settings.mcp.status.connected",
  Pending: "settings.mcp.status.pending",
  Failed: "settings.mcp.status.failed",
  NeedsAuth: "settings.mcp.status.needs_auth",
};

/** A dot only where the provider reported a state; the file answer has none. */
const STATUS_DOT: Record<string, string> = {
  Connected: "bg-emerald-400",
  Pending: "bg-amber-400",
  NeedsAuth: "bg-amber-400",
  Failed: "bg-red-400",
  Disabled: "bg-content/25",
};

const SECRET_FIELDS = new Set(["headers", "environment", "env"]);
const EMPTY_SNAPSHOT: McpSettingsSnapshot = { servers: [], error: "" };

function scopeLabel(scope: string, tr: Translate): string {
  if (scope === "project") return tr("settings.mcp.scope.project");
  if (scope === "user") return tr("settings.mcp.scope.user");
  return scope;
}

function transportLabel(transport: string, tr: Translate): string {
  if (transport === "local" || transport === "stdio") {
    return tr("settings.mcp.transport.local");
  }
  if (
    transport === "remote" ||
    transport === "http" ||
    transport === "https" ||
    transport === "ws" ||
    transport === "wss"
  ) {
    return tr("settings.mcp.transport.remote");
  }
  return transport || "MCP";
}

function hasValue(value: unknown): boolean {
  if (value == null) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value).length > 0;
  return true;
}

function containsCredentials(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(containsCredentials);
  return Object.entries(value).some(([key, child]) =>
    SECRET_FIELDS.has(key)
      ? hasValue(child)
      : containsCredentials(child),
  );
}

function projectConfigNeedsSecretWarning(scope: Scope, config: string): boolean {
  if (scope !== "project") return false;
  try {
    return containsCredentials(JSON.parse(config));
  } catch {
    return false;
  }
}

function McpPicker<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; icon?: ReactNode }[];
  onChange: (value: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const selected = options.find((option) => option.value === value);
  return (
    <div ref={anchor} className="relative min-w-0">
      <span className="text-xs text-content/65">{label}</span>
      <button
        ref={trigger}
        type="button"
        aria-label={`${label}: ${selected?.label ?? value}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="mt-1 flex h-8 w-full items-center gap-2 rounded-md border border-content/10 bg-content/5 px-2 text-left text-[12px] text-content outline-none hover:border-content/20 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
      >
        {selected?.icon}
        <span className="min-w-0 flex-1 truncate">
          {selected?.label ?? value}
        </span>
        <ChevronDown
          aria-hidden
          className={`size-3.5 shrink-0 text-content/50 transition-transform ${open ? "rotate-180" : ""}`}
          strokeWidth={1.75}
        />
      </button>
      <Popover
        open={open}
        anchor={anchor}
        side="bottom"
        align="start"
        width={240}
        maxHeight={320}
        layer={LAYER.dialogPopover}
        autoFocus
        onDismiss={() => setOpen(false)}
        role="listbox"
        aria-label={label}
        data-dialog-popover
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          const choices = Array.from(
            event.currentTarget.querySelectorAll<HTMLButtonElement>(
              '[role="option"]',
            ),
          );
          if (choices.length === 0) return;
          const current = choices.findIndex(
            (choice) => choice === document.activeElement,
          );
          const direction = event.key === "ArrowDown" ? 1 : -1;
          const next =
            current < 0
              ? direction === 1
                ? 0
                : choices.length - 1
              : (current + direction + choices.length) % choices.length;
          choices[next].focus();
        }}
        className="overflow-y-auto overscroll-contain p-1"
      >
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="option"
            aria-selected={value === option.value}
            onClick={() => {
              onChange(option.value);
              setOpen(false);
              trigger.current?.focus();
            }}
            className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] focus-visible:outline-2 focus-visible:outline-accent ${value === option.value ? "bg-selection text-content" : "text-content hover:bg-content/5"}`}
          >
            {option.icon}
            <span className="min-w-0 flex-1 truncate">{option.label}</span>
            {value === option.value ? (
              <Check aria-hidden className="size-3.5 shrink-0" />
            ) : null}
          </button>
        ))}
      </Popover>
    </div>
  );
}

function AddServerModal({
  cwd,
  onClose,
  onAdded,
}: {
  cwd: string;
  onClose: () => void;
  onAdded: () => Promise<void>;
}) {
  const { t } = useLocale();
  const [scope, setScope] = useState<Scope>(SCOPES[0]);
  const [name, setName] = useState("");
  const [config, setConfig] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const secretWarning = useMemo(
    () => projectConfigNeedsSecretWarning(scope, config),
    [scope, config],
  );

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const parsed: unknown = JSON.parse(config);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error(t("settings.mcp.problem.object"));
      }
      setBusy(true);
      setError("");
      await invoke("mcp_add", {
        cwd,
        provider: "opencode",
        scope,
        name: name.trim(),
        config,
      });
      await onAdded();
      onClose();
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={t("settings.mcp.add_title")}
      description={t("settings.mcp.add_description")}
      onClose={onClose}
    >
      <form onSubmit={(event) => void add(event)} className="flex flex-col">
        <ModalBody>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <span className="text-xs text-content/65">
                {t("shell.filters.provider")}
              </span>
              <div className="mt-1 flex h-8 w-full items-center gap-2 rounded-md border border-content/10 bg-content/5 px-2 text-left text-[12px] text-content">
                <HarnessIcon harness="opencode" className="size-3.5 shrink-0" />
                <span className="min-w-0 truncate">
                  {t("settings.mcp.add_provider_value", {
                    label: PROVIDER_LABEL,
                  })}
                </span>
              </div>
            </div>
            <McpPicker
              label={t("settings.mcp.add_scope")}
              value={scope}
              options={SCOPES.map((option) => ({
                value: option,
                label: t(
                  option === "project"
                    ? "settings.mcp.scope.project"
                    : "settings.mcp.scope.user",
                ),
              }))}
              onChange={setScope}
            />
          </div>
          <label className="block text-xs text-content/65">
            {t("settings.mcp.add_name")}{" "}
            <span className="text-content/40">
              {t("settings.mcp.add_name_hint")}
            </span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={`${modalInput} mt-1 w-full`}
              placeholder={t("settings.mcp.add_name_placeholder")}
            />
          </label>
          <label className="block text-xs text-content/65">
            {t("settings.mcp.add_config")}
            <textarea
              required
              value={config}
              onChange={(event) => setConfig(event.target.value)}
              rows={7}
              spellCheck={false}
              className="mt-1 block w-full rounded-md border border-content/10 bg-background-base px-2 py-1.5 font-mono text-xs text-content outline-none focus:border-content/25"
              placeholder={t("settings.mcp.add_placeholder")}
            />
          </label>
          {secretWarning ? (
            <p
              role="status"
              className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-300"
            >
              {t("settings.mcp.project_secret_warning")}
            </p>
          ) : null}
          <p className="text-xs text-content/45">
            {t("settings.mcp.add_hint")}
          </p>
          {error ? <ModalError>{error}</ModalError> : null}
        </ModalBody>
        <ModalFooter>
          <button
            type="button"
            onClick={onClose}
            className={modalButtonGhost}
          >
            {t("settings.worktrees.cancel")}
          </button>
          <button type="submit" disabled={busy} className={modalButtonPrimary}>
            {busy ? t("settings.mcp.add_busy") : t("settings.mcp.add_submit")}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

export function McpSettings({
  cwd,
  recents = [],
}: {
  cwd: string;
  recents?: RecentProject[];
}) {
  const [selection, setSelection] = useState({ initialCwd: cwd, project: cwd });
  const project = selection.initialCwd === cwd ? selection.project : cwd;
  return (
    <McpConnections
      key={project}
      cwd={project}
      projectPicker={
        <SearchableProjectPicker
          cwd={project}
          railCwd={cwd}
          recents={recents}
          className="w-fit max-w-full shrink-0"
          buttonClassName="h-7.5 max-w-full gap-2 bg-content/5 px-2.5 text-[13px] hover:bg-content/12 active:scale-[0.98]"
          onSelectProject={(path) =>
            setSelection({ initialCwd: cwd, project: path })
          }
        />
      }
    />
  );
}

function McpConnections({
  cwd,
  projectPicker,
}: {
  cwd: string;
  projectPicker: ReactNode;
}) {
  const { t } = useLocale();
  const cached = getCachedMcpSettings(cwd);
  const [servers, setServers] = useState<ServerRow[]>(
    cached?.servers ?? [],
  );
  const [loading, setLoading] = useState(!cached);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState(cached?.error ?? "");
  const [addOpen, setAddOpen] = useState(false);
  const refreshGeneration = useRef(0);

  const applySnapshot = useCallback((snapshot: McpSettingsSnapshot) => {
    setServers(snapshot.servers);
    setError(snapshot.error);
    setLoading(false);
  }, []);

  useEffect(
    () => subscribeMcpSettings(cwd, applySnapshot),
    [cwd, applySnapshot],
  );

  const refresh = useCallback(
    async (force = true) => {
      const generation = ++refreshGeneration.current;
      const previous = getCachedMcpSettings(cwd);
      if (!force) {
        setServers(previous?.servers ?? EMPTY_SNAPSHOT.servers);
        setError(previous?.error ?? "");
      }
      setLoading(force || !previous);
      await loadMcpSettings(cwd, force);
      if (generation === refreshGeneration.current) {
        applySnapshot(getCachedMcpSettings(cwd) ?? EMPTY_SNAPSHOT);
      }
    },
    [cwd, applySnapshot],
  );

  useEffect(() => {
    // A server can connect or drop while the page was closed. Revalidate on
    // every mount instead of rendering the session's first snapshot forever.
    void refresh(true);
    return () => {
      refreshGeneration.current += 1;
    };
  }, [refresh]);

  async function login(server: ServerRow) {
    setBusy(server.name);
    setError("");
    try {
      await invoke("mcp_provider_login", {
        cwd,
        provider: server.provider,
        name: server.name,
      });
      await refresh();
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div
      id="setting-mcp-servers"
      data-setting-id="mcp-servers"
      className="space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-sm font-semibold">
              {t("settings.mcp.connections")}
            </h2>
            {projectPicker}
          </div>
          <p className="mt-1 text-xs text-content/55">
            {t("settings.mcp.connections_description")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading || busy !== null}
            className="flex items-center gap-1.5 rounded-md border border-stroke px-3 py-1.5 text-xs hover:bg-content/5 disabled:opacity-50"
          >
            <RefreshCw aria-hidden className="size-3.5" />
            {t("settings.mcp.refresh")}
          </button>
          <button
            type="button"
            aria-label={t("settings.mcp.add")}
            onClick={() => setAddOpen(true)}
            className="grid size-7 place-items-center rounded-md border border-stroke hover:bg-content/5"
          >
            <Plus aria-hidden className="size-3.5" />
          </button>
        </div>
      </div>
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
            <div
              key={`${server.scope}:${server.configPath}:${server.name}`}
              className="flex flex-wrap items-center gap-3 border-b border-content/5 px-4 py-3.5 last:border-b-0"
            >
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
                  <span>{transportLabel(server.transport, t)} ·{" "}</span>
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
                  disabled={busy !== null}
                  onClick={() => void login(server)}
                  className="rounded-md border border-stroke px-2 py-1 text-xs hover:bg-content/5 disabled:opacity-50"
                >
                  {t("settings.mcp.sign_in")}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    void revealPath(server.configPath).catch((cause) =>
                      setError(String(cause)),
                    )
                  }
                  className="rounded-md border border-stroke px-2 py-1 text-xs hover:bg-content/5"
                >
                  {t("settings.mcp.show_config")}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-content/45">
        {t("settings.mcp.footer")}
      </p>
      {addOpen ? (
        <AddServerModal
          cwd={cwd}
          onClose={() => setAddOpen(false)}
          onAdded={refresh}
        />
      ) : null}
    </div>
  );
}
