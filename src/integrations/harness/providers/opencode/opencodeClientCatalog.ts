/**
 * Read-mostly catalog and service routes: saved permissions, config, plugins,
 * models/providers/agents, shells, skills, MCP servers, commands and info.
 */
import type { SavedPermission } from "../../core/types";
import {
  OpenCodeHttp,
  OpenCodeHttpError,
  enc,
  unwrapData,
} from "./opencodeClientHttp";
import {
  listFromResponse,
  parseCommands,
  parseMcpServers,
  parsePlugins,
  parseShell,
  parseShellList,
  parseSkills,
} from "./opencodeClientParsers";
import { asRecord, stringField } from "./opencodeProtocol";
import type {
  OpenCodeCommand,
  OpenCodeConfigEntry,
  OpenCodeMcpServer,
  OpenCodePlugin,
  OpenCodeShell,
  OpenCodeSkill,
} from "./opencodeClientTypes";

export class OpenCodeCatalog {
  constructor(private readonly http: OpenCodeHttp) {}

  /** The permission rules the server stores for "allow always" answers. */
  async listSavedPermissions(): Promise<SavedPermission[]> {
    const response = await this.http.request<unknown>(
      "GET",
      this.http.path("/permission/saved"),
    );
    const list = listFromResponse(response);
    return list
      .map((entry) => {
        const record = asRecord(entry) ?? {};
        const time = asRecord(record.time) ?? {};
        return {
          id: stringField(record, "id")?.trim() ?? "",
          projectID: stringField(record, "projectID") ?? undefined,
          action: stringField(record, "action")?.trim() ?? "",
          resource: stringField(record, "resource")?.trim() ?? "",
          created: typeof time.created === "number" ? time.created : undefined,
          updated: typeof time.updated === "number" ? time.updated : undefined,
        };
      })
      .filter((rule) => rule.id && rule.action && rule.resource);
  }

  /** Drop a stored permission rule. */
  async deleteSavedPermission(id: string): Promise<void> {
    await this.http.request<unknown>(
      "DELETE",
      this.http.path(`/permission/saved/${enc(id)}`),
    );
  }

  /**
   * The config the server reads for a directory, in precedence order: the
   * config directories first, then the documents that override them.
   */
  async getConfig(): Promise<OpenCodeConfigEntry[]> {
    const response = await this.http.request<unknown>(
      "GET",
      this.http.path("/config"),
    );
    const list = listFromResponse(response);
    return list.map((entry) => {
      const record = asRecord(entry) ?? {};
      const type = stringField(record, "type");
      const path = stringField(record, "path") ?? "";
      if (type === "document") {
        return {
          type: "document" as const,
          path,
          info: asRecord(record.info) ?? {},
        };
      }
      return { type: "directory" as const, path };
    });
  }

  /** The plugins the server loaded for this directory. */
  async listPlugins(): Promise<OpenCodePlugin[]> {
    const response = await this.http.request<unknown>(
      "GET",
      this.http.path("/plugin"),
    );
    return parsePlugins(response);
  }

  /** Ask the server whether a plugin has a newer version. */
  async checkPluginUpdates(target?: string): Promise<OpenCodePlugin[]> {
    const response = await this.http.request<unknown>(
      "POST",
      this.http.path("/plugin/check"),
      { body: target ? { target } : {} },
    );
    return parsePlugins(response);
  }

  /** Update the named plugins. The server answers 204 when it is done. */
  async updatePlugins(targets: string[]): Promise<void> {
    if (targets.length === 0) return;
    await this.http.request<unknown>("POST", this.http.path("/plugin/update"), {
      body: { targets },
    });
  }

  async listModels(): Promise<unknown[]> {
    return this.http.request<unknown[]>("GET", this.http.path("/model"));
  }

  async listProviders(): Promise<unknown[]> {
    return this.http.request<unknown[]>("GET", this.http.path("/provider"));
  }

  async listAgents(): Promise<unknown[]> {
    return this.http.request<unknown[]>("GET", this.http.path("/agent"));
  }

  /** The shell commands still running for this directory. */
  async listShells(): Promise<OpenCodeShell[]> {
    const response = await this.http.request<unknown>(
      "GET",
      this.http.path("/shell"),
    );
    return parseShellList(response);
  }

  /** One shell command, including its exit status once it finished. */
  async getShell(id: string): Promise<OpenCodeShell> {
    const response = await this.http.request<unknown>(
      "GET",
      this.http.path(`/shell/${encodeURIComponent(id)}`),
    );
    return parseShell(unwrapData(response));
  }

  /** Stops a running shell command. */
  async deleteShell(id: string): Promise<void> {
    await this.http.request<unknown>(
      "DELETE",
      this.http.path(`/shell/${encodeURIComponent(id)}`),
    );
  }

  /** Combined output captured so far, from an absolute cursor. */
  async shellOutput(
    id: string,
    options?: { cursor?: number; limit?: number },
  ): Promise<{ output: string; cursor: number; truncated: boolean }> {
    const query: Record<string, string> = {};
    if (options?.cursor !== undefined) query.cursor = String(options.cursor);
    if (options?.limit !== undefined) query.limit = String(options.limit);
    const response = await this.http.request<unknown>(
      "GET",
      this.http.path(`/shell/${encodeURIComponent(id)}/output`),
      { query },
    );
    const data = asRecord(unwrapData(response)) ?? {};
    return {
      output: stringField(data, "output") ?? "",
      cursor: typeof data.cursor === "number" ? data.cursor : 0,
      truncated: data.truncated === true,
    };
  }

  /** The skills the server registered for this directory. */
  async listSkills(): Promise<OpenCodeSkill[]> {
    const response = await this.http.request<unknown>(
      "GET",
      this.http.path("/skill"),
    );
    return parseSkills(response);
  }

  /** The MCP servers the server knows for this directory and their state. */
  async listMcp(): Promise<OpenCodeMcpServer[]> {
    const response = await this.http.request<unknown>(
      "GET",
      this.http.path("/mcp"),
    );
    return parseMcpServers(response);
  }

  /**
   * The slash commands the server resolves for this directory: its built-ins
   * plus whatever its config declares. The server only publishes a name and
   * a description; subcommands live in the description text.
   */
  async listCommands(): Promise<OpenCodeCommand[]> {
    const response = await this.http.request<unknown>(
      "GET",
      this.http.path("/command"),
    );
    return parseCommands(response);
  }

  /**
   * Health handshake with the running server. Returns undefined when the
   * service predates `GET /api/info` or answers without the expected shape;
   * the caller keeps the CLI version check in that case.
   */
  async getInfo(): Promise<{ version: string; pid: number } | undefined> {
    let raw: unknown;
    try {
      raw = await this.http.request<unknown>("GET", this.http.path("/info"));
    } catch (error) {
      if (error instanceof OpenCodeHttpError && error.status === 404) {
        return undefined;
      }
      throw error;
    }
    const info = asRecord(raw);
    const version = stringField(info, "version");
    const pid = info?.pid;
    if (!version || typeof pid !== "number") return undefined;
    return { version, pid };
  }

  /**
   * Server default model (`GET /api/model/default`). The shape is the same
   * `Model.Info` the catalog parser consumes: `id` is the selectable name and
   * `modelID` the upstream one.
   */
  async getDefaultModel(): Promise<
    { providerID: string; modelID: string; alias?: string } | undefined
  > {
    const raw = await this.http.request<unknown>(
      "GET",
      this.http.path("/model/default"),
    );
    const info = asRecord(raw);
    const providerID = stringField(info, "providerID");
    const modelID = stringField(info, "modelID");
    const alias = stringField(info, "id");
    const resolved = modelID ?? alias;
    if (!providerID || !resolved) return undefined;
    return {
      providerID,
      modelID: resolved,
      ...(alias ? { alias } : {}),
    };
  }
}
