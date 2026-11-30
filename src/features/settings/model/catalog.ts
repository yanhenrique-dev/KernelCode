import { type LocaleKey, type Translate } from "../../../shared/lib/locale";
import { enTranslate } from "./translate";
import { discordPresenceEnabled } from "./discordPresence";
import { loadGlobalChatBackground } from "./chatBackground/legacy";

/**
 * The sections of Settings and the rows inside them, plus the search that
 * finds a row by name.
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

/**
 * One searchable control. `id` is the row's `data-setting-id` in SettingsView,
 * which is also what Settings scrolls to when it opens on an anchor.
 */
/** What the page and the search need to know before showing a row. */
export type SettingsVisibilityContext = { inset: boolean };

type SettingsEntry = {
  id: string;
  section: SettingsSectionId;
  label: string;
  /** Catalog key for the localized label; falls back to `label`. */
  labelKey?: LocaleKey;
  keywords?: string;
  /** Rows only one workspace layout has. Omitted means every layout. */
  visibleWhen?: (context: SettingsVisibilityContext) => boolean;
};

export const SETTINGS_INDEX: SettingsEntry[] = [
  {
    id: "remote-machines",
    section: "connections",
    label: "Your machines",
    labelKey: "settings.connections.machines.label",
    keywords: "ssh remote connect host server environment",
  },
  {
    id: "mcp-servers",
    section: "mcp",
    label: "MCP servers",
    labelKey: "settings.mcp.servers.label",
    keywords: "tools connections oauth authenticate login add remove",
  },
  {
    id: "monos-enabled",
    section: "monos",
    label: "Show monos",
    labelKey: "settings.monos.enabled.label",
    keywords: "mono agent rail hide",
  },
  {
    id: "rail-monos-pinned",
    section: "monos",
    label: "Pin monos to the icon rail",
    labelKey: "settings.monos.rail_pin.label",
    keywords: "mono rail compact collapsed icons top divider project picker",
  },
  {
    id: "mono-list",
    section: "monos",
    label: "Your monos",
    keywords:
      "mono reset soul name projects sessions sidebar visibility hidden show",
    labelKey: "settings.monos.list.label",
  },
  {
    id: "project-worktrees",
    section: "worktrees",
    label: "Project worktrees",
    labelKey: "settings.worktrees.project.label",
    keywords: "git branch working copy create delete manage",
  },
  {
    id: "update",
    section: "general",
    label: "Version",
    labelKey: "settings.general.update.label",
    keywords: "update upgrade release what's new build changelog atualizacao versao novidades",
  },
  {
    id: "sounds",
    section: "general",
    label: "Sounds",
    labelKey: "settings.general.sounds.label",
    keywords: "audio cue chime mute som aviso silenciar",
  },
  {
    id: "notifications",
    section: "general",
    label: "Notifications",
    labelKey: "settings.section.notifications.label",
    keywords: "notify alert toast permission reminder background notificacao aviso permissao lembrete",
  },
  {
    id: "autostart",
    section: "general",
    label: "Start with the system",
    labelKey: "settings.general.autostart.label",
    keywords: "startup login boot desktop session iniciar sistema",
  },
  {
    id: "autostart-minimized",
    section: "general",
    label: "Start minimized",
    labelKey: "settings.general.autostart.minimized.label",
    keywords: "startup background hidden tray minimizado segundo plano",
  },
  {
    id: "notes",
    section: "general",
    label: "Notes",
    labelKey: "settings.general.notes.label",
    keywords: "notebook markdown rail scratchpad notas anotacoes",
  },
  {
    id: "opencode-stream-filter",
    section: "opencode",
    label: "Event stream filter",
    labelKey: "settings.opencode.stream_filter.label",
    keywords: "events sse stream noise throttle wire opencode",
  },
  {
    id: "performance-gpu",
    section: "general",
    label: "Performance and GPU",
    labelKey: "settings.general.performance.title",
    keywords:
      "gpu renderer renderizador diagnostico diagnostic fps frames quadros teste webkit desempenho performance",
  },
  {
    id: "hardware-acceleration",
    section: "general",
    label: "Accelerated composition",
    labelKey: "settings.general.hardware_acceleration.label",
    keywords:
      "gpu webkit rendering performance restart composicao composição aceleracao aceleração",
  },
  {
    id: "disable-dmabuf-renderer",
    section: "general",
    label: "DMA-BUF renderer",
    labelKey: "settings.general.disable_dmabuf_renderer.label",
    keywords: "gpu dma-buf dmabuf webkit rendering performance restart",
  },
  {
    id: "force-vblank-timer",
    section: "general",
    label: "Frame pacing",
    labelKey: "settings.general.force_vblank_timer.label",
    keywords:
      "gpu vblank vsync sync tearing stutter scroll rolagem ritmo quadros reiniciar",
  },
  {
    id: "prevent-sleep",
    section: "general",
    label: "Prevent sleep during turns",
    labelKey: "settings.general.prevent_sleep.label",
    keywords: "suspend sleep inhibit power awake lid turn",
  },
  {
    id: "discord-presence",
    section: "general",
    label: "Discord presence",
    labelKey: "settings.general.discord.enabled",
    keywords: "discord rich presence activity status rpc profile compartilhar",
  },
  {
    id: "discord-presence-project",
    section: "general",
    label: "Discord project name",
    labelKey: "settings.general.discord.project",
    keywords: "discord presence project name privacy privacidade projeto",
    visibleWhen: () => discordPresenceEnabled.load(),
  },
  {
    id: "discord-presence-style",
    section: "general",
    label: "Discord activity text",
    labelKey: "settings.general.discord.style",
    keywords: "discord presence text style activity texto",
    visibleWhen: () => discordPresenceEnabled.load(),
  },
  {
    id: "discord-presence-approval",
    section: "general",
    label: "Discord approval state",
    labelKey: "settings.general.discord.approval",
    keywords: "discord presence approval waiting aguardando aprovacao",
    visibleWhen: () => discordPresenceEnabled.load(),
  },
  {
    id: "visual-effects",
    section: "general",
    label: "Visual effects",
    labelKey: "settings.general.visual_effects.label",
    keywords: "blur backdrop animation motion reduced effects performance",
  },
  {
    id: "working-agents",
    section: "general",
    label: "Working agents",
    labelKey: "settings.general.working_agents.label",
    keywords: "live running sessions rail card",
  },
  {
    id: "language",
    section: "general",
    label: "Interface language",
    labelKey: "settings.general.language.row",
    keywords: "idioma language english portugues pt-br translate localization",
  },
  {
    id: "theme",
    section: "appearance",
    label: "Theme",
    labelKey: "settings.appearance.theme.label",
    keywords: "dark light system appearance mode",
  },
  {
    id: "workspace-theme",
    section: "appearance",
    label: "Workspace theme",
    labelKey: "settings.workspace_theme.label",
    keywords:
      "color colour palette scheme preset inset harbor moss ember orchid",
    visibleWhen: ({ inset }) => inset,
  },
  {
    id: "accent-color",
    section: "appearance",
    label: "Accent color",
    labelKey: "settings.appearance.accent.label",
    keywords: "highlight bubble send button tint",
  },
  {
    id: "diff-colors",
    section: "appearance",
    label: "Diff colors",
    keywords:
      "colorblind color blind accessibility added removed red green blue orange high contrast changes",
    labelKey: "settings.appearance.diff_palette.label",
  },
  {
    id: "file-tabs",
    section: "appearance",
    label: "File tabs",
    labelKey: "settings.files.file_tabs.label",
    keywords:
      "editor open top workspace normal session pane beside chat abas arquivos barra de abas barra superior top bar",
  },
  {
    id: "tab-animations",
    section: "appearance",
    label: "Tab animations",
    labelKey: "settings.files.tab_animations.label",
    keywords: "motion open close resize transition animações animacoes abas",
  },
  {
    id: "hue",
    section: "appearance",
    label: "Hue",
    labelKey: "settings.appearance.hue.label",
    keywords: "tint color chrome",
    visibleWhen: ({ inset }) => !inset,
  },
  {
    id: "saturation",
    section: "appearance",
    label: "Saturation",
    labelKey: "settings.appearance.saturation.label",
    keywords: "tint color neutral grey gray",
    visibleWhen: ({ inset }) => !inset,
  },
  {
    id: "dark-lightness",
    section: "appearance",
    label: "Dark-mode lightness",
    labelKey: "settings.appearance.dark_lightness.label",
    keywords: "black brightness contrast background",
    visibleWhen: ({ inset }) => !inset,
  },
  {
    id: "inset-glass",
    section: "appearance",
    label: "Transparent window",
    labelKey: "settings.workspace_theme.transparent_window",
    keywords: "glass inset translucent transparency opaque desktop blur layout",
    visibleWhen: ({ inset }) => inset,
  },
  {
    id: "sidebar-opacity",
    section: "appearance",
    label: "Sidebar opacity",
    labelKey: "settings.appearance.sidebar_opacity.label",
    keywords: "glass translucent transparency vibrancy",
    visibleWhen: ({ inset }) => !inset,
  },
  {
    id: "interface-blur",
    section: "appearance",
    label: "Interface blur",
    labelKey: "settings.appearance.interface_blur.label",
    keywords: "popover dialog picker toast glass backdrop",
    visibleWhen: ({ inset }) => !inset,
  },
  {
    id: "main-pane-glass",
    section: "appearance",
    label: "Glass",
    labelKey: "settings.appearance.main_pane_glass.label",
    keywords: "blur glass translucent transparency body window background",
    visibleWhen: ({ inset }) => !inset,
  },
  {
    id: "inset-layout",
    section: "appearance",
    label: "New layout",
    labelKey: "settings.providers.new_layout",
    keywords:
      "classic preview sidebar navigation tabs inset workspace card rounded floating linear frame novo layout",
  },
  {
    id: "interface-scale",
    section: "appearance",
    label: "Interface scale",
    labelKey: "settings.appearance.interface_scale.label",
    keywords: "zoom font size bigger smaller ui escala",
  },
  {
    id: "collapsed-project-rail",
    section: "appearance",
    label: "Collapsed project rail",
    labelKey: "settings.appearance.collapsed_rail.label",
    keywords:
      "sidebar compact icons hidden navigation layout rail coluna projetos recolhida",
  },
  {
    id: "show-excluded-files",
    section: "appearance",
    label: "Show excluded files",
    labelKey: "settings.files.show_excluded.label",
    keywords:
      "explorer gitignore ignored hidden files tree excluídos excluidos ignorados",
  },
  {
    id: "chat-background",
    section: "appearance",
    label: "Chat background",
    labelKey: "settings.appearance.chat_background.title",
    keywords: "wallpaper image picture opacity backdrop papel fundo imagem opacidade",
  },
  {
    id: "chat-background-panel-image",
    section: "appearance",
    label: "Image",
    labelKey: "settings.appearance.chat_background.tab.image",
    keywords: "chat background wallpaper file choose change remove",
    visibleWhen: () =>
      (loadGlobalChatBackground().config.source?.kind ?? "none") !== "none",
  },
  {
    id: "chat-background-panel-effects",
    section: "appearance",
    label: "Effects",
    labelKey: "settings.appearance.chat_background.tab.effects",
    keywords: "chat background wallpaper blur grain vignette motion",
    visibleWhen: () =>
      (loadGlobalChatBackground().config.source?.kind ?? "none") !== "none",
  },
  {
    id: "chat-background-panel-profiles",
    section: "appearance",
    label: "Profiles",
    labelKey: "settings.appearance.chat_background.tab.profiles",
    keywords: "chat background wallpaper save import export schedule",
  },
  {
    id: "transcript-layout",
    section: "chat",
    label: "Transcript layout",
    labelKey: "settings.chat.transcript_layout.label",
    keywords: "full width chat bubble message",
  },
  {
    id: "anchor-prompts",
    section: "chat",
    label: "Anchor prompts to top",
    labelKey: "settings.chat.anchor_prompts.label",
    keywords: "scroll position sticky message",
  },
  {
    id: "paced-reveal",
    section: "chat",
    label: "Smooth text reveal",
    labelKey: "settings.chat.paced_reveal",
    keywords: "streaming pacing immediate latency performance animation",
  },
  {
    id: "message-outline",
    section: "chat",
    label: "Message outline",
    labelKey: "settings.chat.message_outline.label",
    keywords: "message headings outline navigation indice mensagens",
  },
  {
    id: "edit-line-counts",
    section: "chat",
    label: "Line counts on edits",
    labelKey: "settings.chat.edit_counts.label",
    keywords: "diff additions deletions changed lines contagem linhas",
  },
  {
    id: "follow-up",
    section: "chat",
    label: "Follow-up behavior",
    labelKey: "settings.chat.follow_up.label",
    keywords:
      "queue steer interrupt send while running background tasks mono plan orchestration",
  },
  {
    id: "model-controls",
    section: "chat",
    label: "Model controls",
    labelKey: "settings.chat.model_controls.label",
    keywords:
      "effort thinking reasoning fast service tier model picker composer mono automation",
  },
  {
    id: "composer-autocorrect",
    section: "chat",
    label: "Autocorrect",
    labelKey: "settings.chat.autocorrect.label",
    keywords: "spelling spell check autocorrect typo composer mono",
  },
  {
    id: "composer-mascot",
    section: "chat",
    label: "Composer mascot",
    labelKey: "settings.experimental.composer_mascot.label",
    keywords: "runner animation coin fun",
  },
  {
    id: "format-on-save",
    section: "chat",
    label: "Format on save",
    labelKey: "settings.chat.format_on_save.label",
    keywords: "prettier quotes editor save format",
  },
  {
    id: "diff-view",
    section: "chat",
    label: "Diff view",
    labelKey: "settings.chat.diff_view.label",
    keywords: "unified editor review changes working tree",
  },
  {
    id: "html-preview",
    section: "chat",
    label: "HTML preview",
    labelKey: "settings.chat.html_preview.label",
    keywords: "html preview render page browser iframe sandbox file editor",
  },
  {
    id: "empty-session-games",
    section: "chat",
    label: "Empty session games",
    labelKey: "settings.experimental.empty_session_games.label",
    keywords: "pacman snake arcade grid fun",
  },
  {
    id: "pets",
    section: "chat",
    label: "Pets",
    labelKey: "settings.appearance.pets.label",
    keywords: "custom pixel mascot hidden pet draw",
  },
  {
    id: "default-agent",
    section: "providers",
    label: "Default agent",
    labelKey: "settings.providers.default.title",
    keywords: "opencode provider agent default model",
  },
  {
    id: "agent-clis",
    section: "providers",
    label: "Agent CLIs",
    labelKey: "settings.providers.group.title",
    keywords: "opencode binary path",
  },
  {
    id: "mask-emails",
    section: "providers",
    label: "Mask account emails",
    labelKey: "settings.providers.usage.mask_emails.label",
    keywords: "email privacy blur hide screenshot account",
  },
  {
    id: "idle-agents",
    section: "providers",
    label: "Keep idle agents ready",
    labelKey: "settings.providers.idle.label",
    keywords: "memory ram cpu performance process warm park background",
  },
  {
    id: "project-notifications",
    section: "inbox",
    label: "Project notifications",
    labelKey: "notifications.project_title",
    keywords: "mute resume sounds banners reminders categories",
  },
  {
    id: "github",
    section: "inbox",
    label: "GitHub",
    keywords: "gh cli connect pull request sign in",
  },
  {
    id: "gitlab",
    section: "inbox",
    label: "GitLab",
    keywords: "token self-managed merge request connect",
  },
  {
    id: "azuredevops",
    section: "inbox",
    label: "ADO",
    keywords: "azure devops boards repos pull request pat organization connect",
  },
  {
    id: "jira",
    section: "inbox",
    label: "Jira",
    keywords: "atlassian cloud site email api token issues projects connect",
  },
  {
    id: "linear",
    section: "inbox",
    label: "Linear",
    keywords: "api key issues teams connect",
  },
  {
    id: "show-archived",
    section: "archive",
    label: "Show archived in the sidebar",
    labelKey: "settings.archive.show_archived.label",
    keywords: "hidden conversations list",
  },
];

export type SettingsSearchResult = {
  section: SettingsSectionId;
  sectionLabel: string;
  /** Row to scroll to, or `null` when the whole section matched. */
  settingId: string | null;
  label: string;
};

/** Ranks a label/keyword pair against a lowercased needle; `null` means no match. */
function matchScore(
  needle: string,
  label: string,
  keywords?: string,
): number | null {
  const lower = label.toLowerCase();
  if (lower.startsWith(needle)) return 0;
  if (lower.includes(needle)) return 1;
  if (keywords?.toLowerCase().includes(needle)) return 2;
  return null;
}

export function isSettingVisible(
  id: string,
  context: SettingsVisibilityContext,
): boolean {
  const entry = SETTINGS_INDEX.find((item) => item.id === id);
  return entry?.visibleWhen ? entry.visibleWhen(context) : true;
}

/** Individual settings first, then whole sections, so a row wins its own name. */
export function searchSettings(
  query: string,
  limit = 8,
  visibility?: SettingsVisibilityContext,
  tr: Translate = enTranslate,
): SettingsSearchResult[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const count = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 8;
  const scored: { score: number; result: SettingsSearchResult }[] = [];

  for (const entry of SETTINGS_INDEX) {
    if (visibility && entry.visibleWhen && !entry.visibleWhen(visibility))
      continue;
    const label = entry.labelKey ? tr(entry.labelKey) : entry.label;
    const score = matchScore(needle, label, entry.keywords);
    if (score == null) continue;
    scored.push({
      score,
      result: {
        section: entry.section,
        sectionLabel: settingsSectionLabel(entry.section, tr),
        settingId: entry.id,
        label,
      },
    });
  }

  for (const section of SETTINGS_SECTIONS) {
    const score = matchScore(
      needle,
      tr(`settings.section.${section.id}.label` as LocaleKey),
      `${tr(
        `settings.section.${section.id}.description` as LocaleKey,
      )} ${section.keywords ?? ""}`,
    );
    if (score == null) continue;
    scored.push({
      score: score + 0.5,
      result: {
        section: section.id,
        settingId: null,
        sectionLabel: tr(`settings.section.${section.id}.label` as LocaleKey),
        label: tr(`settings.section.${section.id}.label` as LocaleKey),
      },
    });
  }

  return scored
    .sort(
      (a, b) =>
        a.score - b.score || a.result.label.localeCompare(b.result.label),
    )
    .slice(0, count)
    .map((item) => item.result);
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
