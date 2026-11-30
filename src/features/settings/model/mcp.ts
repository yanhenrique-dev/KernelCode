export type McpConnection = {
  provider: "opencode";
  name: string;
  scope: "local" | "project" | "user";
  configPath: string;
  transport: string;
  enabled?: boolean;
  /** The provider's live state: connected, pending, failed, needs_auth… */
  status?: string;
  /** Why the provider could not connect, when it reported a reason. */
  error?: string;
};

export const MCP_PROVIDER_LABELS: Record<McpConnection["provider"], string> = {
  opencode: "OpenCode",
};
