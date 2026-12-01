/**
 * Facade for the model layer. The pieces live in sibling `models*` modules:
 * catalog state and defaults, matching/resolution, settings, storage, and
 * provider selection. Importers keep using this module.
 */

export type { AgentModel, ModelSetting, ModelSettingChoice } from "./modelTypes";

export {
  MODELS,
  allModels,
  defaultModelId,
  findModel,
  getModelSnapshot,
  hasLiveCatalog,
  hasProbedCatalog,
  modelsFor,
  resetHarnessModelOverlays,
  setHarnessModels,
  subscribeModels,
} from "./modelsCatalog";

export {
  matchModel,
  matchModelSource,
  modelContextWindow,
  nativeModelId,
  resolveModel,
} from "./modelsMatching";

export {
  defaultModelSettings,
  defaultSessionChoice,
  firstEnabledHarness,
  isEffortSettingId,
  isFastSettingId,
  mergeModelSettings,
  modelEffortLabel,
  modelEffortSetting,
  needsProviderRepair,
  preferredModelId,
  preferredModelSettings,
  recentPickerModels,
  visibleModelProviders,
} from "./modelsSelection";

export {
  type LastModelChoice,
  getPickerVisibilitySnapshot,
  isPickerProviderVisible,
  loadDefaultModels,
  loadFavoriteModels,
  loadHiddenPickerProviders,
  loadLastModelChoice,
  loadLastModelSettings,
  loadRecentModelChoices,
  saveDefaultModel,
  saveFavoriteModels,
  saveLastModelChoice,
  saveLastModelSettings,
  savePickerProviderVisible,
  saveRecentModelChoice,
  subscribePickerVisibility,
  toggleFavoriteModels,
} from "./modelsStorage";
