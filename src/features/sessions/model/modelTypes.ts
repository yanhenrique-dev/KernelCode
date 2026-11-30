import type { HarnessId } from "./harness";

export type ModelSettingChoice = {
  value: string;
  label: string;
};

export type ModelSetting = {
  id: string;
  label: string;
  kind: "select" | "toggle";
  value: string;
  options: ModelSettingChoice[];
  description?: string;
};

export type AgentModel = {
  id: string;
  harness: HarnessId;
  name: string;
  nativeId?: string;
  /** Concrete native id a moving alias (`opus`) currently launches. */
  aliasTarget?: string;
  /** Upstream provider inside a multi-provider harness such as OpenCode. */
  provider?: {
    id: string;
    name: string;
  };
  settings?: ModelSetting[];
  /** Context window, when the harness catalog reports one. */
  contextWindow?: number;
  /** Upstream integration that owns the provider (e.g. `opencode`). */
  integrationID?: string;
  /** Provider activation from the live catalog (`enabled`/`disabled`). */
  activation?: string;
  /** Model status from the live catalog (`active`/`deprecated`). */
  status?: string;
  /** Zero-cost models are labelled as free, like the OpenCode TUI. */
  free?: boolean;
  /** Epoch ms when the model was released, when reported. */
  released?: number;
};
