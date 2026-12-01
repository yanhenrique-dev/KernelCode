import type { AppearanceSettings } from "./appearanceSettings";
import {
  AppearanceLayoutSection,
  AppearanceTranslucencySection,
} from "./AppearanceChromeSections";
import { AppearanceThemeSection } from "./AppearanceThemeSection";
import { ChatBackgroundCard } from "./ChatBackgroundCard";
import { useColorScheme } from "./useColorScheme";

export { ChatBackgroundCard };

/**
 * Appearance is composed from the theme, the classic-layout translucency, the
 * chat background and the workspace layout. The inset workspace hides the
 * tint and translucency groups; its one glass switch lives with the theme.
 */
export function AppearancePage({
  appearance,
}: {
  appearance: AppearanceSettings;
}) {
  const { theme, glass, layout } = appearance;
  const glassDisabled = useColorScheme() === "light";
  const inset = glass.insetLayout;

  return (
    <>
      <AppearanceThemeSection
        theme={theme}
        glass={glass}
        inset={inset}
        glassDisabled={glassDisabled}
      />
      <AppearanceTranslucencySection
        glass={glass}
        glassDisabled={glassDisabled}
      />
      <ChatBackgroundCard appearance={appearance} />
      <AppearanceLayoutSection glass={glass} layout={layout} />
    </>
  );
}
