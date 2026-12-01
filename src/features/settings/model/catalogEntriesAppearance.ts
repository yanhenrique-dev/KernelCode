import { loadGlobalChatBackground } from "./chatBackground/legacy";
import type { SettingsEntry } from "./catalogTypes";

/** Rows on the Appearance page, including the chat-background panels. */
export const APPEARANCE_ENTRIES: SettingsEntry[] = [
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
];
