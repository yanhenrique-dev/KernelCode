/**
 * Model and agent selection for an OpenCode session. The server is the source
 * of truth, so every turn re-asserts the selection instead of trusting a local
 * cache.
 */
import { harnessMessage } from "../../core/messages";
import { OpenCodeHttp, enc } from "./opencodeClientHttp";
import { asRecord, stringField } from "./opencodeProtocol";

export class OpenCodeTurnConfig {
  /** `provider/model` -> variants the server reports. Loaded at most once. */
  private modelVariants: Map<string, Set<string>> | null = null;

  constructor(
    private readonly http: OpenCodeHttp,
    private readonly listModels: () => Promise<unknown[]>,
  ) {}

  async configureTurn(input: {
    sessionID: string;
    model: { providerID: string; modelID: string };
    agent?: string;
    variant?: string;
  }): Promise<void> {
    const updates: Promise<void>[] = [
      this.setModel(input.sessionID, input.model, input.variant),
    ];
    if (input.agent) updates.push(this.setAgent(input.sessionID, input.agent));
    await Promise.all(updates);
  }

  async setModel(
    sessionID: string,
    model: { providerID: string; modelID: string },
    variant?: string,
  ): Promise<void> {
    // Re-assert on every turn instead of trusting a local cache: another
    // OpenCode client may have changed the session's model, and the server's
    // selection events are filtered out of this stream.
    await this.assertKnownVariant(model, variant);
    await this.http.request<unknown>(
      "POST",
      this.http.path(`/session/${enc(sessionID)}/model`),
      {
        body: {
          model: {
            providerID: model.providerID,
            id: model.modelID,
            ...(variant ? { variant } : {}),
          },
        },
      },
    );
  }

  /**
   * Refuses a variant the server does not list before creating a turn. The
   * server rejects it too, but only after the session and prompt exist. A
   * failed probe leaves the map empty, so an older server keeps working and
   * the server-side error remains the fallback.
   */
  private async assertKnownVariant(
    model: { providerID: string; modelID: string },
    variant?: string,
  ): Promise<void> {
    if (!variant) return;
    this.modelVariants ??= await this.loadModelVariants();
    const known = this.modelVariants.get(
      `${model.providerID}/${model.modelID}`,
    );
    if (known && !known.has(variant)) {
      throw new Error(
        harnessMessage("harness.opencode.unknown_variant", {
          model: `${model.providerID}/${model.modelID}`,
          variant,
        }),
      );
    }
  }

  private async loadModelVariants(): Promise<Map<string, Set<string>>> {
    const variantsByModel = new Map<string, Set<string>>();
    let raw: unknown[];
    try {
      raw = await this.listModels();
    } catch {
      return variantsByModel;
    }
    for (const value of Array.isArray(raw) ? raw : []) {
      const record = asRecord(value);
      const providerID = stringField(record, "providerID");
      if (!record || !providerID) continue;
      const id = stringField(record, "id");
      const modelID = stringField(record, "modelID");
      // `id` is the selectable name and may carry the provider prefix; the
      // catalog stores the stripped form in `nativeId`.
      const selectable = id?.startsWith(`${providerID}/`)
        ? id.slice(providerID.length + 1)
        : (id ?? modelID);
      if (!selectable) continue;
      const variants = new Set<string>();
      if (Array.isArray(record.variants)) {
        for (const variant of record.variants) {
          const variantID =
            typeof variant === "string"
              ? variant
              : stringField(asRecord(variant), "id");
          if (variantID) variants.add(variantID);
        }
      } else {
        for (const variantID of Object.keys(asRecord(record.variants) ?? {})) {
          variants.add(variantID);
        }
      }
      variantsByModel.set(`${providerID}/${selectable}`, variants);
      if (modelID && modelID !== selectable) {
        variantsByModel.set(`${providerID}/${modelID}`, variants);
      }
    }
    return variantsByModel;
  }

  private async setAgent(sessionID: string, agent: string): Promise<void> {
    // See setModel: the server is the source of truth for both selections.
    await this.http.request<unknown>(
      "POST",
      this.http.path(`/session/${enc(sessionID)}/agent`),
      { body: { agent } },
    );
  }
}
