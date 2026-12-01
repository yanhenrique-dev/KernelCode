/** Shapes shared by the workspace theme palettes and their CSS variables. */

import type { LocaleKey } from "../../../shared/lib/locale";

export type WorkspaceThemeId =
  | "default"
  | "harbor"
  | "moss"
  | "ember"
  | "orchid"
  | "tidepool"
  | "dune"
  | "rosewood"
  | "glacier"
  | "arcade"
  | "ink";

export type WorkspacePalette = {
  /** The shell behind the sidebar, tabs and footer. Also the native glass tint. */
  surface: string;
  /** The card, as painted over the window glass (dark mode only uses glass). */
  panel: string;
  /** The card when the window is opaque. */
  panelSolid: string;
  content: string;
  accent: string;
  link: string;
  heading: string;
  /** Code colours, read through the `--syntax-*` variables. */
  syntax: SyntaxPalette;
};

type SyntaxPalette = Record<(typeof SYNTAX_KEYS)[number], string>;

/** The code-colour slots every palette fills. */
export const SYNTAX_KEYS = [
  "keyword",
  "callable",
  "string",
  "type",
  "tag",
  "number",
  "comment",
  "property",
  "meta",
  "invalid",
] as const;

export type WorkspaceTheme = {
  id: WorkspaceThemeId;
  labelKey: LocaleKey;
  dark: WorkspacePalette;
  light: WorkspacePalette;
};
