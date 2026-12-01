import { useLocale } from "../../../shared/lib/locale";
import {
  INTERFACE_BLUR_MAX,
  INTERFACE_BLUR_MIN,
  SIDEBAR_OPACITY_MAX,
  SIDEBAR_OPACITY_MIN,
} from "../model/appearance";
import { isSettingVisible } from "../model/settings";
import { UI_SCALE_PERCENTS } from "../model/uiScale";
import type { AppearanceSettings } from "./appearanceSettings";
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

/** The translucency of the classic layout: tint opacity and blur. */
export function AppearanceTranslucencySection({
  glass,
  glassDisabled,
}: {
  glass: AppearanceSettings["glass"];
  glassDisabled: boolean;
}) {
  const { t } = useLocale();
  const percent = Math.round(glass.opacity * 100);
  const visibility = { inset: glass.insetLayout };

  if (!isSettingVisible("sidebar-opacity", visibility)) return null;

  return (
    <PlainCard>
      <CardSection
        title={t("settings.appearance.translucency_group.title")}
        description={
          glassDisabled
            ? t("settings.appearance.translucency_group.disabled")
            : t("settings.appearance.translucency_group.description")
        }
      >
        <Row
          id="sidebar-opacity"
          label={t("settings.appearance.sidebar_opacity.label")}
          description={
            glassDisabled || glass.bodyGlass
              ? t("settings.appearance.sidebar_opacity.description")
              : t("settings.appearance.sidebar_opacity.glass_disabled")
          }
        >
          <Slider
            label={t("settings.appearance.sidebar_opacity.slider")}
            value={percent}
            display={`${percent}%`}
            min={Math.round(SIDEBAR_OPACITY_MIN * 100)}
            max={Math.round(SIDEBAR_OPACITY_MAX * 100)}
            onChange={glass.onOpacity}
            disabled={glassDisabled || !glass.bodyGlass}
          />
        </Row>
        <Row
          id="main-pane-glass"
          label={t("settings.appearance.main_pane_glass.label")}
          description={t("settings.appearance.main_pane_glass.description")}
        >
          <Toggle
            label={t("settings.appearance.main_pane_glass.label")}
            on={glass.bodyGlass}
            onChange={glass.onBodyGlass}
            disabled={glassDisabled}
          />
        </Row>
        <Row
          id="interface-blur"
          label={t("settings.appearance.interface_blur.label")}
          description={t(
            "settings.appearance.interface_blur.intensity_description",
          )}
        >
          <Slider
            label={t("settings.appearance.interface_blur.slider")}
            value={glass.interfaceBlur}
            display={`${glass.interfaceBlur}px`}
            min={INTERFACE_BLUR_MIN}
            max={INTERFACE_BLUR_MAX}
            onChange={glass.onInterfaceBlur}
            disabled={glassDisabled}
          />
        </Row>
      </CardSection>
    </PlainCard>
  );
}

/** The workspace layout: panes, the rail, scale and file display. */
export function AppearanceLayoutSection({
  glass,
  layout,
}: {
  glass: AppearanceSettings["glass"];
  layout: AppearanceSettings["layout"];
}) {
  const { t } = useLocale();

  return (
    <Group title={t("settings.appearance.layout_group.title")}>
      <Row
        id="inset-layout"
        label={t("settings.providers.new_layout")}
        description={t("settings.providers.new_layout.description")}
      >
        <Toggle
          label={t("settings.providers.new_layout")}
          on={glass.insetLayout}
          onChange={glass.onInsetLayout}
        />
      </Row>
      <Row
        id="collapsed-project-rail"
        label={t("settings.appearance.collapsed_rail.label")}
        description={t("settings.appearance.collapsed_rail.description")}
      >
        <Segmented
          label={t("settings.appearance.collapsed_rail.label")}
          value={layout.collapsedProjectRailMode}
          options={[
            {
              value: "compact",
              label: t("settings.appearance.collapsed_rail.compact"),
            },
            {
              value: "hidden",
              label: t("settings.appearance.collapsed_rail.hidden"),
            },
          ]}
          onChange={layout.onCollapsedProjectRailMode}
        />
      </Row>
      <Row
        id="interface-scale"
        label={t("settings.appearance.interface_scale.label")}
        description={t("settings.appearance.interface_scale.description")}
      >
        <Select
          label={t("settings.appearance.interface_scale.slider")}
          value={String(Math.round(layout.uiScale * 100))}
          options={UI_SCALE_PERCENTS.map((percent) => ({
            value: String(percent),
            label: `${percent}%`,
          }))}
          onChange={(value) => layout.onUiScale(Number(value))}
        />
      </Row>
      <Row
        id="show-excluded-files"
        label={t("settings.files.show_excluded.label")}
        description={t("settings.files.show_excluded.description")}
      >
        <Toggle
          label={t("settings.files.show_excluded.label")}
          on={layout.showExcludedFiles}
          onChange={layout.onShowExcludedFiles}
        />
      </Row>
      <Row
        id="file-tabs"
        label={t("settings.files.file_tabs.label")}
        description={t("settings.general.file_tabs.description")}
      >
        <Segmented
          label={t("settings.general.file_tabs.toggle")}
          value={layout.fileTabMode}
          options={[
            {
              value: "pane",
              label: t("settings.general.file_tabs.beside_chat"),
            },
            {
              value: "workspace",
              label: t("settings.general.file_tabs.top_bar"),
            },
          ]}
          onChange={layout.onFileTabMode}
        />
      </Row>
      <Row
        id="tab-animations"
        label={t("settings.files.tab_animations.label")}
        description={t("settings.general.tab_animations.description")}
      >
        <Toggle
          label={t("settings.general.tab_animations.toggle")}
          on={layout.tabAnimationsEnabled}
          onChange={layout.onTabAnimationsEnabled}
        />
      </Row>
    </Group>
  );
}
