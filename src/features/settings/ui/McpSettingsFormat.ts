import type { Translate } from "../../../shared/lib/locale";
import type { LocaleKey } from "../../../shared/lib/localeStrings";
import {
  MCP_PROVIDER_LABELS,
  type McpConnection,
} from "../model/mcp";
import type { McpSettingsSnapshot } from "../data/mcpSettingsCache";

export type Scope = McpConnection["scope"];
export type ServerRow = McpConnection & { status: string };

export const PROVIDER_LABEL = MCP_PROVIDER_LABELS.opencode;
export const SCOPES: Scope[] = ["project", "user"];
export const EMPTY_SNAPSHOT: McpSettingsSnapshot = { servers: [], error: "" };

export const STATUS_KEY: Record<string, LocaleKey> = {
  Configured: "settings.mcp.status.configured",
  Disabled: "settings.mcp.status.disabled",
  Invalid: "settings.mcp.status.invalid",
  Connected: "settings.mcp.status.connected",
  Pending: "settings.mcp.status.pending",
  Failed: "settings.mcp.status.failed",
  NeedsAuth: "settings.mcp.status.needs_auth",
};

/** A dot only where the provider reported a state; the file answer has none. */
export const STATUS_DOT: Record<string, string> = {
  Connected: "bg-emerald-400",
  Pending: "bg-amber-400",
  NeedsAuth: "bg-amber-400",
  Failed: "bg-red-400",
  Disabled: "bg-content/25",
};

const SECRET_FIELDS = new Set(["headers", "environment", "env"]);

export function scopeLabel(scope: string, tr: Translate): string {
  if (scope === "project") return tr("settings.mcp.scope.project");
  if (scope === "user") return tr("settings.mcp.scope.user");
  return scope;
}

export function transportLabel(transport: string, tr: Translate): string {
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

/** Flags a project-scoped config that carries headers, env or secrets. */
export function projectConfigNeedsSecretWarning(
  scope: Scope,
  config: string,
): boolean {
  if (scope !== "project") return false;
  try {
    return containsCredentials(JSON.parse(config));
  } catch {
    return false;
  }
}
