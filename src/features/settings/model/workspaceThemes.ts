/** Colour themes for the inset workspace. Each one paints the shell around the
 * card, the card itself, text, accent and the markdown link/heading colours,
 * with its own dark and light palette. "Default" sets nothing, so the
 * stylesheet's neutral greys and the hue/saturation tint stay in charge.
 *
 * The palette data, lookup and CSS variables live in the sibling modules;
 * this stays the public entry point so imports and persisted ids keep working
 * unchanged. */

export type {
  WorkspacePalette,
  WorkspaceThemeId,
} from "./workspaceThemesTypes";
export {
  WORKSPACE_THEME_DEFAULT,
  WORKSPACE_THEMES,
  isWorkspaceThemeId,
  workspaceTheme,
} from "./workspaceThemesDefinitions";
export {
  WORKSPACE_THEME_VARIABLE_NAMES,
  workspaceThemeVariables,
} from "./workspaceThemesVariables";
