import { discordPresenceEnabled } from "./discordPresence";
import type { SettingsEntry } from "./catalogTypes";

/**
 * Rows on the General page. The OpenCode event filter sits between them at
 * its position in the search index.
 */
export const GENERAL_ENTRIES: SettingsEntry[] = [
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
];
