/** The `--wt-*` CSS variables a workspace theme writes on the document root. */

import {
  WORKSPACE_THEME_DEFAULT,
  workspaceTheme,
} from "./workspaceThemesDefinitions";
import {
  SYNTAX_KEYS,
  type WorkspacePalette,
  type WorkspaceThemeId,
} from "./workspaceThemesTypes";

const PALETTE_KEYS = [
  "surface",
  "panel",
  "panelSolid",
  "content",
  "accent",
  "link",
  "heading",
] as const satisfies readonly (keyof WorkspacePalette)[];

const CAPITAL_LETTER = /[A-Z]/g;

function variableName(scheme: "dark" | "light", key: string) {
  const kebab = key.replace(CAPITAL_LETTER, (letter) => `-${letter.toLowerCase()}`);
  return `--wt-${scheme}-${kebab}`;
}

/** The `--wt-*` variables the stylesheet reads under `html.layout-inset`, or
 * none for the default theme. */
export function workspaceThemeVariables(
  id: WorkspaceThemeId,
): Record<string, string> {
  if (id === WORKSPACE_THEME_DEFAULT) return {};
  const theme = workspaceTheme(id);
  const variables: Record<string, string> = {};
  for (const scheme of ["dark", "light"] as const) {
    for (const key of PALETTE_KEYS) {
      variables[variableName(scheme, key)] = theme[scheme][key];
    }
    for (const key of SYNTAX_KEYS) {
      variables[variableName(scheme, `syntax-${key}`)] =
        theme[scheme].syntax[key];
    }
  }
  return variables;
}

/** Every variable any theme can set, so switching themes clears the last one. */
export const WORKSPACE_THEME_VARIABLE_NAMES: readonly string[] = (
  ["dark", "light"] as const
).flatMap((scheme) => [
  ...PALETTE_KEYS.map((key) => variableName(scheme, key)),
  ...SYNTAX_KEYS.map((key) => variableName(scheme, `syntax-${key}`)),
]);
