import { useCallback, useState, type ReactNode } from "react";
import { invoke } from "../../../platform/tauri/invoke";
import { revealPath } from "../../../platform/tauri/fs";
import { SearchableProjectPicker } from "../../projects/ui/SearchableProjectPicker";
import type { RecentProject } from "../../projects/model/recents";
import { useLocale } from "../../../shared/lib/locale";
import { Plus, RefreshCw } from "../../../shared/ui/icons";
import { McpSettingsAddServerModal } from "./McpSettingsAddServerModal";
import { McpSettingsServerList } from "./McpSettingsServerList";
import type { Scope, ServerRow } from "./McpSettingsFormat";
import { useMcpSettingsServers } from "./useMcpSettingsServers";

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
  const addServer = useCallback(
    async ({
      scope,
      name,
      config,
    }: {
      scope: Scope;
      name: string;
      config: string;
    }) => {
      await invoke("mcp_add", {
        cwd,
        provider: "opencode",
        scope,
        name,
        config,
      });
    },
    [cwd],
  );
  const loginProvider = useCallback(
    async (server: ServerRow) => {
      await invoke("mcp_provider_login", {
        cwd,
        provider: server.provider,
        name: server.name,
      });
    },
    [cwd],
  );
  const { servers, loading, busy, error, setError, refresh, login } =
    useMcpSettingsServers(cwd, loginProvider);
  const [addOpen, setAddOpen] = useState(false);
  const showConfig = (server: ServerRow) => {
    void revealPath(server.configPath).catch((cause) =>
      setError(String(cause)),
    );
  };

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
      <McpSettingsServerList
        servers={servers}
        loading={loading}
        busy={busy !== null}
        error={error}
        onSignIn={(server) => void login(server)}
        onShowConfig={showConfig}
      />
      <p className="text-xs text-content/45">
        {t("settings.mcp.footer")}
      </p>
      {addOpen ? (
        <McpSettingsAddServerModal
          onAdd={addServer}
          onClose={() => setAddOpen(false)}
          onAdded={refresh}
        />
      ) : null}
    </div>
  );
}
