import { homeDir } from "../../../../platform/tauri/fs";
import type {
  AgentModel,
  ModelSetting,
  ModelSettingChoice,
} from "../../../../features/sessions/model/modelTypes";
import { execChild, resolveOpenCodeBinary } from "../../core/child";
import { OpenCodeClient } from "./opencodeClient";
import { resolveOpenCodeV2Service } from "./opencodeService";
import {
  asRecord,
  assertSupportedOpenCodeVersion,
  OpenCodeVersionError,
  inferDefaultAgent,
  inferDefaultVariant,
  KNOWN_HIDDEN_AGENTS,
  openCodeVariantLabel,
  parseOpenCodeVersion,
  sortOpenCodeVariants,
  stringField,
  titleCaseSlug,
} from "./opencodeProtocol";
import { upstreamProviderName } from "../../core/providerNames";
import { CatalogError } from "../../core/catalogError";
import { loadLocale, t as translate } from "../../../../shared/lib/locale";

const tr = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) =>
  translate(loadLocale(), key, vars);


const SLUG_LINE_RE = /^(\S+\/\S+)\s*$/;


type OpenCodeModelJson = {
  id?: string;
  name?: string;
  variants?: Record<string, unknown>;
  limit?: { context?: number; input?: number; output?: number };
  status?: string;
  cost?: number;
  released?: number;
};

type ParsedProvider = {
  id: string;
  name: string;
  integrationID?: string;
  activation?: string;
  models: Record<string, OpenCodeModelJson>;
};

/** CLI JSON is untrusted: `null` and arrays are not model objects. */
function isOpenCodeModelJson(value: unknown): value is OpenCodeModelJson {
  return asRecord(value) !== null;
}

/**
 * A catalog limit is only usable when it is a finite positive number. The
 * schema types it as an integer but accepts any signed value, and JSON can
 * decode an oversized exponent to Infinity; neither is a real context window.
 */
function positiveFiniteNumber(
  rec: Record<string, unknown> | null,
  key: string,
): number | undefined {
  const value = rec?.[key];
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

export type OpenCodeAgent = {
  name: string;
  mode: string;
  hidden: boolean;
};

/** Waits before an empty catalog is treated as a real failure. A cold
 * service can take several seconds to load its providers. */
const EMPTY_CATALOG_RETRY_MS = [500, 1_000, 2_000, 4_000, 8_000] as const;
let catalogProbeSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** Test seam: keep retry waits out of the unit suite. */
export function setCatalogProbeSleep(sleep: (ms: number) => Promise<void>): void {
  catalogProbeSleep = sleep;
}

/**
 * Read the OpenCode catalog without touching cache or UI state. The registry
 * owns the probe lifecycle; this function only retries an empty response while
 * a cold service loads its providers.
 */
export async function loadOpenCodeCatalog(): Promise<{
  models: AgentModel[];
  defaultId?: string;
}> {
  for (let attempt = 0; ; attempt += 1) {
    const result = await discoverOpenCodeCatalog();
    if (result.models.length > 0) return result;
    if (attempt >= EMPTY_CATALOG_RETRY_MS.length) {
      throw new CatalogError(
        "models-empty",
        tr("settings.providers.catalog.reason.models-empty"),
      );
    }
    await catalogProbeSleep(EMPTY_CATALOG_RETRY_MS[attempt]!);
  }
}

export async function discoverOpenCodeModels(
  workingDirectory?: string,
): Promise<AgentModel[]> {
  return (await discoverOpenCodeCatalog(workingDirectory)).models;
}

export async function discoverOpenCodeCatalog(
  workingDirectory?: string,
): Promise<{ models: AgentModel[]; defaultId?: string }> {
  let path: string;
  try {
    ({ path } = await resolveOpenCodeBinary());
  } catch (error) {
    throw new CatalogError(
      "no-binary",
      error instanceof Error ? error.message : String(error),
    );
  }
  const cwd = workingDirectory ?? (await homeDir());
  let versionOut: string;
  try {
    versionOut = await execChild(path, ["--version"], cwd, "opencode");
  } catch (error) {
    throw new CatalogError(
      "probe-failed",
      error instanceof Error ? error.message : String(error),
    );
  }
  try {
    assertSupportedOpenCodeVersion(parseOpenCodeVersion(versionOut));
  } catch (error) {
    if (error instanceof CatalogError) throw error;
    if (error instanceof OpenCodeVersionError) {
      throw new CatalogError(
        error.reason === "unreadable" ? "parse-error" : "unsupported-version",
        error.message,
      );
    }
    throw new CatalogError(
      "parse-error",
      error instanceof Error ? error.message : String(error),
    );
  }
  try {
    return await discoverOpenCodeV2Models(path, cwd);
  } catch (error) {
    if (error instanceof CatalogError) throw error;
    throw new CatalogError(
      "probe-failed",
      error instanceof Error ? error.message : String(error),
    );
  }
}

async function discoverOpenCodeV2Models(
  path: string,
  cwd: string,
): Promise<{ models: AgentModel[]; defaultId?: string }> {
  const service = await resolveOpenCodeV2Service(path, cwd);
  // Catalog requests stay on the server's default location: location-scoped
  // requests return an empty model snapshot for some projects on 2.x and a
  // 500 for directories the server has not registered.
  const client = new OpenCodeClient(service.url, "");
  const [rawModels, rawProviders, rawAgents, defaultModel] = await Promise.all([
    client.listModels(),
    client.listProviders(),
    // Agent discovery is optional: its failure must not lose models and
    // providers.
    client.listAgents().catch(() => []),
    // The server default is a hint, not a requirement: without it the first
    // catalog entry stays the default.
    client.getDefaultModel().catch(() => undefined),
  ]);
  const models = flattenOpenCodeModels(
    parseV2Catalog(rawModels, rawProviders),
    parseV2Agents(rawAgents),
  );
  return {
    models,
    defaultId: matchDefaultModelId(models, defaultModel),
  };
}

function matchDefaultModelId(
  models: AgentModel[],
  ref: { providerID: string; modelID: string; alias?: string } | undefined,
): string | undefined {
  if (!ref) return undefined;
  const bare = (id: string) =>
    id.startsWith(`${ref.providerID}/`)
      ? id.slice(ref.providerID.length + 1)
      : id;
  const modelID = bare(ref.modelID);
  const alias = ref.alias ? bare(ref.alias) : undefined;
  return models.find(
    (model) =>
      model.provider?.id === ref.providerID &&
      (model.nativeId === `${ref.providerID}/${modelID}` ||
        (alias !== undefined &&
          model.nativeId === `${ref.providerID}/${alias}`)),
  )?.id;
}

export function parseV2Catalog(
  rawModels: unknown[],
  rawProviders: unknown[],
): {
  providers: Map<string, ParsedProvider>;
  connected: string[];
} {
  const providerNames = new Map<string, string>();
  const providerMeta = new Map<
    string,
    { integrationID?: string; activation?: string }
  >();
  for (const value of rawProviders) {
    const provider = asRecord(value);
    const id = stringField(provider, "id");
    if (id) {
      providerNames.set(
        id,
        stringField(provider, "name") ?? openCodeProviderName(id),
      );
      const integrationID = stringField(provider, "integrationID");
      const activation = stringField(provider, "activation");
      if (integrationID || activation) {
        providerMeta.set(id, {
          ...(integrationID ? { integrationID } : {}),
          ...(activation ? { activation } : {}),
        });
      }
    }
  }
  const providers = new Map<string, ParsedProvider>();
  for (const value of rawModels) {
    const model = asRecord(value);
    if (!model) continue;
    const providerID = stringField(model, "providerID");
    // `id` is the selectable name and can be an alias that differs from the
    // upstream `modelID` (e.g. id "openai/coding", modelID "gpt-5.2").
    const rawId = stringField(model, "id") ?? stringField(model, "modelID");
    const modelID =
      providerID && rawId?.startsWith(`${providerID}/`)
        ? rawId.slice(providerID.length + 1)
        : rawId;
    if (!providerID || !modelID || model?.enabled === false) continue;
    let provider = providers.get(providerID);
    if (!provider) {
      provider = {
        id: providerID,
        name: providerNames.get(providerID) ?? openCodeProviderName(providerID),
        ...(providerMeta.get(providerID) ?? {}),
        // Model ids are server input; a null prototype keeps keys such as
        // "__proto__" as ordinary entries instead of mutating the map's prototype.
        models: Object.create(null) as Record<string, OpenCodeModelJson>,
      };
      providers.set(providerID, provider);
    }
    const variants = Array.isArray(model.variants)
      ? Object.fromEntries(
          model.variants.flatMap((variant) => {
            const id = stringField(asRecord(variant), "id");
            return id ? [[id, variant]] : [];
          }),
        )
      : (asRecord(model.variants) ?? {});
    const limit = asRecord(model.limit);
    const status = stringField(model, "status");
    const cost = model.cost;
    const released = positiveFiniteNumber(asRecord(model.time), "released");
    provider.models[modelID] = {
      id: modelID,
      name: stringField(model, "name"),
      variants,
      limit: limit
        ? {
            context: positiveFiniteNumber(limit, "context"),
            input: positiveFiniteNumber(limit, "input"),
            output: positiveFiniteNumber(limit, "output"),
          }
        : undefined,
      ...(status ? { status } : {}),
      ...(typeof cost === "number" && Number.isFinite(cost) ? { cost } : {}),
      ...(released !== undefined ? { released } : {}),
    };
  }
  return { providers, connected: [...providers.keys()] };
}

export function parseV2Agents(rawAgents: unknown[]): OpenCodeAgent[] {
  return rawAgents.flatMap((value) => {
    const agent = asRecord(value);
    // v2 sessions resolve agents by `id` ("build"); `name` is a display label ("Build").
    const name = stringField(agent, "id") ?? stringField(agent, "name");
    if (!name) return [];
    return [
      {
        name,
        mode: stringField(agent, "mode") ?? "all",
        hidden: agent?.hidden === true || KNOWN_HIDDEN_AGENTS.has(name),
      },
    ];
  });
}

export function parseModelsCliOutput(stdout: string): {
  providers: Map<string, ParsedProvider>;
  connected: string[];
} {
  const providers = new Map<string, ParsedProvider>();
  const lines = stdout.split("\n");
  let currentSlug: string | null = null;
  const jsonLines: string[] = [];

  const flushModel = () => {
    const slug = currentSlug;
    const jsonStr = jsonLines.join("\n").trim();
    currentSlug = null;
    jsonLines.length = 0;
    if (slug === null || jsonStr.length === 0) return;
    try {
      const parsed: unknown = JSON.parse(jsonStr);
      if (!isOpenCodeModelJson(parsed)) return;
      const model = parsed;
      const separator = slug.indexOf("/");
      if (separator > 0) {
        const providerID = slug.slice(0, separator);
        const modelID = slug.slice(separator + 1);
        let provider = providers.get(providerID);
        if (!provider) {
          provider = {
            id: providerID,
            name: openCodeProviderName(providerID),
            models: Object.create(null) as Record<string, OpenCodeModelJson>,
          };
          providers.set(providerID, provider);
        }
        provider.models[modelID] = model;
      }
    } catch {
      // Skip unparseable model JSON
    }
  };

  for (const line of lines) {
    const slugMatch = line.trimStart().startsWith("{")
      ? null
      : SLUG_LINE_RE.exec(line);
    if (slugMatch) {
      flushModel();
      currentSlug = slugMatch[1]!;
    } else if (currentSlug !== null) {
      jsonLines.push(line);
    }
  }
  flushModel();
  return { providers, connected: [...providers.keys()] };
}

export function flattenOpenCodeModels(
  parsed: { providers: Map<string, ParsedProvider>; connected: string[] },
  agents: OpenCodeAgent[],
): AgentModel[] {
  const connected = new Set(parsed.connected);
  const primaryAgents = agents.filter(
    (agent) =>
      !agent.hidden && (agent.mode === "primary" || agent.mode === "all"),
  );
  const models: AgentModel[] = [];
  for (const provider of parsed.providers.values()) {
    if (!connected.has(provider.id)) continue;
    if (provider.activation === "disabled") continue;
    for (const [modelId, model] of Object.entries(provider.models)) {
      // Match the OpenCode TUI: a deprecated model is never offered, while a
      // missing status (older catalogs/fixtures) stays selectable.
      if (model.status === "deprecated") continue;
      const name = model.name?.trim() || titleCaseSlug(modelId);
      const nativeId = `${provider.id}/${model.id ?? modelId}`;
      const contextWindow = model.limit?.context;
      models.push({
        id: `opencode:${nativeId}`,
        harness: "opencode",
        name,
        nativeId,
        provider: { id: provider.id, name: provider.name },
        settings: openCodeModelSettings(provider.id, model, primaryAgents),
        ...(contextWindow && contextWindow > 0 ? { contextWindow } : {}),
        ...(provider.integrationID
          ? { integrationID: provider.integrationID }
          : {}),
        ...(provider.activation ? { activation: provider.activation } : {}),
        ...(model.status ? { status: model.status } : {}),
        ...(model.cost === 0 ? { free: true } : {}),
        ...(model.released !== undefined ? { released: model.released } : {}),
      });
    }
  }
  return models.sort((left, right) => left.name.localeCompare(right.name));
}

/** Resolve OpenCode provider slugs using the shared upstream display names. */
export function openCodeProviderName(providerID: string): string {
  return upstreamProviderName(providerID);
}

function openCodeModelSettings(
  providerID: string,
  model: OpenCodeModelJson,
  agents: OpenCodeAgent[],
): ModelSetting[] | undefined{
  const settings: ModelSetting[] = [];
  const variantValues = sortOpenCodeVariants(Object.keys(model.variants ?? {}));
  if (variantValues.length > 0) {
    const defaultVariant = inferDefaultVariant(providerID, variantValues);
    const options: ModelSettingChoice[] = variantValues.map((value) => ({
      value,
      label: openCodeVariantLabel(value),
    }));
    settings.push({
      id: "variant",
      label: tr("model.setting.variant"),
      kind: "select",
      value: defaultVariant ?? options[0].value,
      options,
    });
  }
  if (agents.length > 0) {
    const defaultAgent = inferDefaultAgent(agents);
    settings.push({
      id: "agent",
      label: "Agent",
      kind: "select",
      value: defaultAgent ?? agents[0].name,
      options: agents.map((agent) => ({
        value: agent.name,
        label: titleCaseSlug(agent.name),
      })),
    });
  }
  return settings.length > 0 ? settings : undefined;
}
