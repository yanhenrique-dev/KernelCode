import type { AgentModel, ModelSetting } from "../model/models";

export type MenuEntry =
  | { kind: "setting"; setting: ModelSetting }
  | { kind: "model" };

export type Submenu =
  | { kind: "setting"; setting: ModelSetting }
  | { kind: "models" };

export type RecentMenu = { models: AgentModel[] };

export const MODEL_PICKER_MENU_WIDTH = 250;
