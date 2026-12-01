import type { SettingsEntry } from "./catalogTypes";

/** Rows on the MCP, Monos, Chat and Providers pages. */
export const MCP_ENTRIES: SettingsEntry[] = [
  {
    id: "mcp-servers",
    section: "mcp",
    label: "MCP servers",
    labelKey: "settings.mcp.servers.label",
    keywords: "tools connections oauth authenticate login add remove",
  },
];

export const MONOS_ENTRIES: SettingsEntry[] = [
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
];

export const CHAT_ENTRIES: SettingsEntry[] = [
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
];

export const PROVIDERS_ENTRIES: SettingsEntry[] = [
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
];
