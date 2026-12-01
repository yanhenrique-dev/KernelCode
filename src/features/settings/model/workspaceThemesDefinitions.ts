/** The ordered workspace theme list and the lookup used for saved ids. */

import { WORKSPACE_THEMES_CORE } from "./workspaceThemesPalettesCore";
import { WORKSPACE_THEMES_EXTENDED } from "./workspaceThemesPalettesExtended";
import type { WorkspaceTheme, WorkspaceThemeId } from "./workspaceThemesTypes";

export const WORKSPACE_THEME_DEFAULT: WorkspaceThemeId = "default";

/** Every theme, in the order the settings picker lists them. */
export const WORKSPACE_THEMES: readonly WorkspaceTheme[] = [
  ...WORKSPACE_THEMES_CORE,
  ...WORKSPACE_THEMES_EXTENDED,
];

const BY_ID = new Map<string, WorkspaceTheme>(
  WORKSPACE_THEMES.map((theme) => [theme.id, theme]),
);

export function isWorkspaceThemeId(value: unknown): value is WorkspaceThemeId {
  return typeof value === "string" && BY_ID.has(value);
}

export function workspaceTheme(id: WorkspaceThemeId): WorkspaceTheme {
  return BY_ID.get(id) ?? WORKSPACE_THEMES[0];
}
