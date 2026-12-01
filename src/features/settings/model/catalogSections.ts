import { type LocaleKey, type Translate } from "../../../shared/lib/locale";
import { enTranslate } from "./translate";

/**
 * The Settings rail groups and the sections that list under them.
 */

/** Rail buckets. Sections list in order under their group label. */
type SettingsGroupId = "app" | "agents" | "workspace";

export const SETTINGS_GROUPS: { id: SettingsGroupId; label: string }[] = [
  { id: "app", label: "App" },
  { id: "agents", label: "Agents" },
  { id: "workspace", label: "Workspace" },
];

type SettingsSectionShape = {
  id: string;
  group: SettingsGroupId;
  label: string;
  description: string;
  /** Extra words search matches the section on, beyond its label. */
  keywords?: string;
};

export const SETTINGS_SECTIONS = [
  {
    id: "general",
    group: "app",
    label: "General",
    description:
      "The build you are running, how KernelCode reaches you, and the panels it shows.",
    keywords: "version update sounds notifications notes rail",
  },
  {
    id: "connections",
    group: "app",
    label: "Connections",
    description: "Connect your machines and run agents remotely through SSH.",
    keywords: "ssh remote host machine server environment always on",
  },
  {
    id: "appearance",
    group: "app",
    label: "Appearance",
    description:
      "Theme, tint, translucency, workspace layout, and conversation backgrounds.",
    keywords:
      "theme dark light color accent glass blur zoom scale wallpaper rail sidebar",
  },
  {
    id: "keybindings",
    group: "app",
    label: "Keybindings",
    description:
      "Every shortcut the workspace handles, from the app menu and the key handler.",
    keywords: "shortcut hotkey keyboard binding",
  },
  {
    id: "chat",
    group: "agents",
    label: "Chat",
    description:
      "How transcripts read, what the composer does with a follow-up, how files save, and how diffs open.",
    keywords:
      "transcript composer prompt message diff review layout format save editor",
  },
  {
    id: "providers",
    group: "agents",
    label: "Providers",
    description:
      "Provider accounts, agent CLIs KernelCode can drive, and the model new sessions start with.",
    keywords: "account sign in login model opencode cli default hooks conta entrar modelo padrao",
  },
  {
    id: "mcp",
    group: "agents",
    label: "MCP",
    description:
      "Find MCP servers across providers and manage their connections.",
    keywords: "tools servers connections oauth authenticate login opencode",
  },
  {
    id: "opencode",
    group: "agents",
    label: "Plugins & config",
    description:
      "The plugins you installed for OpenCode and the config files it reads.",
    keywords: "plugin extension update version config file opencode",
  },
  {
    id: "skills",
    group: "agents",
    label: "Skills",
    description:
      "Discover and manage file skills from project, personal, and OpenCode folders.",
    keywords: "skill instructions prompt",
  },
  {
    id: "permissions",
    group: "agents",
    label: "Permissions",
    description:
      "Review saved “Always allow” rules and the workspace policies OpenCode applies to this project.",
    keywords:
      "permission allow always rule saved approval security policy policies deny workspace",
  },
  {
    id: "monos",
    group: "agents",
    label: "Monos",
    description:
      "The resident agent beside your tabs, and which projects have one.",
    keywords: "mono resident agent mascot claim project title bar",
  },
  {
    id: "inbox",
    group: "workspace",
    label: "Inbox",
    description:
      "Manage Inbox services and notification preferences for each project.",
    keywords:
      "github gitlab linear jira atlassian azure devops connect token integration",
  },
  {
    id: "archive",
    group: "workspace",
    label: "Archive",
    description: "Projects and conversations you have archived.",
    keywords: "archived restore delete hidden",
  },
  {
    id: "worktrees",
    group: "workspace",
    label: "Worktrees",
    description: "Manage additional worktrees for each project.",
    keywords: "git branch worktree working copy project create delete",
  },
] as const satisfies readonly SettingsSectionShape[];

export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]["id"];

type SettingsSection = Omit<SettingsSectionShape, "id"> & {
  id: SettingsSectionId;
};

export function settingsSectionsByGroup(tr: Translate = enTranslate): {
  id: SettingsGroupId;
  label: string;
  sections: SettingsSection[];
}[] {
  return SETTINGS_GROUPS.map((group) => ({
    ...group,
    label: tr(
      (
        {
          app: "settings.group.app",
          agents: "settings.group.agents",
          workspace: "settings.group.workspace",
        } as Record<SettingsGroupId, LocaleKey>
      )[group.id],
    ),
    sections: SETTINGS_SECTIONS.filter((section) => section.group === group.id)
      .map((section) => ({
        ...section,
        label: tr(`settings.section.${section.id}.label` as LocaleKey),
        description: tr(
          `settings.section.${section.id}.description` as LocaleKey,
        ),
      })),
  })).filter((group) => group.sections.length > 0);
}

export function sectionLabelKey(id: SettingsSectionId): LocaleKey {
  return `settings.section.${id}.label` as LocaleKey;
}

export function sectionDescriptionKey(id: SettingsSectionId): LocaleKey {
  return `settings.section.${id}.description` as LocaleKey;
}

export function settingsSectionLabel(
  id: SettingsSectionId,
  tr: Translate = enTranslate,
): string {
  return SETTINGS_SECTIONS.some((section) => section.id === id)
    ? tr(sectionLabelKey(id))
    : tr("settings.section.general.label");
}

export function settingsSectionDescription(
  id: SettingsSectionId,
  tr: Translate = enTranslate,
): string {
  return SETTINGS_SECTIONS.some((section) => section.id === id)
    ? tr(sectionDescriptionKey(id))
    : "";
}
