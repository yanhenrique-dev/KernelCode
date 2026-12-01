import { useLocale } from "../../../shared/lib/locale";
import {
  THEME_DARK_LIGHTNESS_MAX,
  THEME_DARK_LIGHTNESS_MIN,
  THEME_HUE_MAX,
  THEME_HUE_MIN,
  THEME_SATURATION_MAX,
  THEME_SATURATION_MIN,
} from "../model/appearance";
import { isSettingVisible } from "../model/settings";
import {
  WORKSPACE_THEMES,
  isWorkspaceThemeId,
  type WorkspacePalette,
} from "../model/workspaceThemes";
import type { AppearanceSettings } from "./appearanceSettings";
import { AccentColorPicker } from "./AccentColorPicker";
import {
  CardSection,
  Group,
  PlainCard,
  Row,
  Segmented,
  Select,
  Slider,
  Toggle,
} from "./controls";

/** The theme choice, the workspace palette and the accent. */
export function AppearanceThemeSection({
  theme,
  glass,
  inset,
  glassDisabled,
}: {
  theme: AppearanceSettings["theme"];
  glass: AppearanceSettings["glass"];
  inset: boolean;
  glassDisabled: boolean;
}) {
  const { t } = useLocale();
  const visibility = { inset };

  return (
    <>
      <Group
        title={t("settings.appearance.theme_group.title")}
        description={
          inset
            ? t("settings.workspace_theme.group.description")
            : t("settings.appearance.theme_group.description")
        }
      >
        <Row
          id="theme"
          label={t("settings.appearance.theme.label")}
          description={t("settings.appearance.theme.description")}
        >
          <Segmented
            label={t("settings.appearance.theme.label")}
            value={theme.preference}
            options={[
              { value: "system", label: t("settings.appearance.theme.system") },
              { value: "dark", label: t("settings.appearance.theme.dark") },
              { value: "light", label: t("settings.appearance.theme.light") },
            ]}
            onChange={theme.onPreference}
          />
        </Row>
        {isSettingVisible("workspace-theme", visibility) ? (
          <Row
            id="workspace-theme"
            label={t("settings.workspace_theme.label")}
            description={t("settings.workspace_theme.description")}
          >
            <div className="w-48">
              <Select
                label={t("settings.workspace_theme.label")}
                value={theme.workspaceTheme}
                options={WORKSPACE_THEMES.map((theme) => ({
                  value: theme.id,
                  label: t(theme.labelKey),
                  icon: (
                    <WorkspaceThemeSwatch
                      palette={glassDisabled ? theme.light : theme.dark}
                    />
                  ),
                }))}
                onChange={(value) => {
                  if (isWorkspaceThemeId(value)) theme.onWorkspaceTheme(value);
                }}
              />
            </div>
          </Row>
        ) : null}
        {isSettingVisible("inset-glass", visibility) ? (
          <Row
            id="inset-glass"
            label={t("settings.workspace_theme.transparent_window")}
            description={
              glassDisabled || !glass.kdeBlurSupported
                ? t("settings.workspace_theme.transparent_window.linux_hint")
                : undefined
            }
          >
            <Toggle
              label={t("settings.workspace_theme.transparent_window")}
              on={glass.insetGlass}
              onChange={glass.onInsetGlass}
              disabled={glassDisabled || !glass.kdeBlurSupported}
            />
          </Row>
        ) : null}
        <Row
          id="accent-color"
          label={t("settings.appearance.accent.label")}
          description={t("settings.appearance.accent.description")}
        >
          <AccentColorPicker
            value={theme.accentColor}
            onChange={theme.onAccentColor}
          />
        </Row>
        <Row
          id="diff-colors"
          label={t("settings.appearance.diff_palette.label")}
          description={t("settings.appearance.diff_palette.description")}
        >
          <Segmented
            label={t("settings.appearance.diff_palette.label")}
            value={theme.diffPalette}
            options={[
              {
                value: "default",
                label: t("settings.appearance.diff_palette.default"),
              },
              {
                value: "colorblind",
                label: t("settings.appearance.diff_palette.colorblind"),
              },
              {
                value: "high-contrast",
                label: t("settings.appearance.diff_palette.high_contrast"),
              },
            ]}
            onChange={theme.onDiffPalette}
          />
        </Row>
      </Group>

      {isSettingVisible("hue", visibility) ? (
        <PlainCard>
          <CardSection
            title={t("settings.appearance.color_group.title")}
            description={t("settings.appearance.color_group.description")}
          >
            <Row
              id="hue"
              label={t("settings.appearance.hue.label")}
              description={t("settings.appearance.hue.description")}
            >
              <Slider
                label={t("settings.appearance.hue.slider")}
                value={theme.hue}
                display={`${theme.hue}°`}
                min={THEME_HUE_MIN}
                max={THEME_HUE_MAX}
                onChange={(value) => theme.onTint({ hue: value })}
              />
            </Row>
            <Row
              id="saturation"
              label={t("settings.appearance.saturation.label")}
              description={t("settings.appearance.saturation.description")}
            >
              <Slider
                label={t("settings.appearance.saturation.slider")}
                value={theme.saturation}
                display={`${theme.saturation}%`}
                min={THEME_SATURATION_MIN}
                max={THEME_SATURATION_MAX}
                onChange={(value) => theme.onTint({ saturation: value })}
              />
            </Row>
            <Row
              id="dark-lightness"
              label={t("settings.appearance.dark_lightness.label")}
              description={
                glassDisabled
                  ? t("settings.appearance.dark_lightness.disabled")
                  : t("settings.appearance.dark_lightness.description")
              }
            >
              <Slider
                label={t("settings.appearance.dark_lightness.slider")}
                value={theme.darkLightness}
                display={`${theme.darkLightness}%`}
                min={THEME_DARK_LIGHTNESS_MIN}
                max={THEME_DARK_LIGHTNESS_MAX}
                onChange={theme.onDarkLightness}
                disabled={glassDisabled}
              />
            </Row>
          </CardSection>
        </PlainCard>
      ) : null}
    </>
  );
}

/** The shell, the card inside it and the accent, at the size of a menu icon. */
function WorkspaceThemeSwatch({ palette }: { palette: WorkspacePalette }) {
  return (
    <span
      aria-hidden
      className="relative block size-4 overflow-hidden rounded-[4px] border border-content/15"
      style={{ background: palette.surface }}
    >
      <span
        className="absolute inset-y-[3px] right-0 left-[5px] rounded-l-[2px]"
        style={{ background: palette.panelSolid }}
      />
      <span
        className="absolute top-[6px] left-[8px] size-[5px] rounded-full"
        style={{ background: palette.accent }}
      />
    </span>
  );
}
