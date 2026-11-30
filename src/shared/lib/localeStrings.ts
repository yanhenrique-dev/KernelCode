import { enShell } from "./locales/en/shell";
import { ptBRShell } from "./locales/ptBR/shell";
import { enWorkspaceTools } from "./locales/en/workspace-tools";
import { ptBRWorkspaceTools } from "./locales/ptBR/workspace-tools";
import { enWorkspaceTabs } from "./locales/en/workspace-tabs";
import { ptBRWorkspaceTabs } from "./locales/ptBR/workspace-tabs";
import { enInbox } from "./locales/en/inbox";
import { ptBRInbox } from "./locales/ptBR/inbox";
import { enSessions } from "./locales/en/sessions";
import { ptBRSessions } from "./locales/ptBR/sessions";
import { enIntegrations } from "./locales/en/integrations";
import { ptBRIntegrations } from "./locales/ptBR/integrations";
import { enAutomations } from "./locales/en/automations";
import { ptBRAutomations } from "./locales/ptBR/automations";
import { enSettingsAdvanced } from "./locales/en/settings-advanced";
import { ptBRSettingsAdvanced } from "./locales/ptBR/settings-advanced";
import { enSettingsGeneral } from "./locales/en/settings-general";
import { ptBRSettingsGeneral } from "./locales/ptBR/settings-general";
import { enSettingsConnections } from "./locales/en/settings-connections";
import { ptBRSettingsConnections } from "./locales/ptBR/settings-connections";
import { enSettingsAppearance } from "./locales/en/settings-appearance";
import { ptBRSettingsAppearance } from "./locales/ptBR/settings-appearance";

export const en = {
  ...enShell,
  ...enWorkspaceTools,
  ...enWorkspaceTabs,
  ...enInbox,
  ...enSessions,
  ...enIntegrations,
  ...enAutomations,
  ...enSettingsAdvanced,
  ...enSettingsGeneral,
  ...enSettingsConnections,
  ...enSettingsAppearance,
};

export type LocaleKey = keyof typeof en;

export const ptBR: Record<LocaleKey, string> = {
  ...ptBRShell,
  ...ptBRWorkspaceTools,
  ...ptBRWorkspaceTabs,
  ...ptBRInbox,
  ...ptBRSessions,
  ...ptBRIntegrations,
  ...ptBRAutomations,
  ...ptBRSettingsAdvanced,
  ...ptBRSettingsGeneral,
  ...ptBRSettingsConnections,
  ...ptBRSettingsAppearance,
};
