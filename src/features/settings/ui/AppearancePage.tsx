import { useLocale } from "../../../shared/lib/locale";
import type { LocaleKey } from "../../../shared/lib/localeStrings";
import { ImagePlus, Loader } from "../../../shared/ui/icons";
import { useContext, useEffect, useRef, useState } from "react";
import {
  ColorPickerPopover,
  ColorSwatchRow,
} from "../../../shared/ui/ColorPickerPopover";
import { Popover } from "../../../shared/ui/Popover";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { ChatBackgroundPreview } from "./ChatBackgroundPreview";
import { useChatBackgroundPreviewEffect } from "./useChatBackgroundPreviewEffect";
import { useChatPaneMetrics, useImageSize } from "./useChatBackgroundPreview";
import {
  ChatBackgroundAdjustControls,
  ChatBackgroundFramingControls,
} from "./ChatBackgroundImageControls";
import { EffectParamsControls } from "./chatBackground/EffectParamsControls";
import { ProfilesTab } from "./chatBackground/ProfilesTab";
import { backgroundSourceCss } from "../model/chatBackground/sources";
import { useColorScheme } from "./useColorScheme";
import {
  WORKSPACE_THEMES,
  isWorkspaceThemeId,
  type WorkspacePalette,
} from "../model/workspaceThemes";
import {
  ACCENT_COLOR_DEFAULT,
  CHAT_BACKGROUND_OPACITY_MAX,
  CHAT_BACKGROUND_OPACITY_MIN,
  CHAT_BACKGROUND_EMPTY_OPACITY_DEFAULT,
  CHAT_BACKGROUND_SESSION_OPACITY_DEFAULT,
  CHAT_BACKGROUND_FADE_DEFAULT,
  CHAT_BACKGROUND_FIXED_ON_SPLIT_DEFAULT,
  CHAT_BACKGROUND_SCOPE_DEFAULT,
  chatBackgroundSrc,
  INTERFACE_BLUR_MAX,
  INTERFACE_BLUR_MIN,
  SIDEBAR_OPACITY_MAX,
  SIDEBAR_OPACITY_MIN,
  THEME_DARK_LIGHTNESS_MAX,
  THEME_DARK_LIGHTNESS_MIN,
  THEME_HUE_MAX,
  THEME_HUE_MIN,
  THEME_SATURATION_MAX,
  THEME_SATURATION_MIN,
  NEW_THREAD_BACKGROUND_EFFECTS,
  newThreadBackgroundEffectLabel,
  newThreadBackgroundEffectDescription,
} from "../model/appearance";
import { UI_SCALE_PERCENTS } from "../model/uiScale";
import { basename } from "../../../platform/tauri/fs";
import { isSettingVisible } from "../model/settings";
import { type AppearanceSettings } from "./appearanceSettings";
import {
  CardSection,
  PlainCard,
  Group,
  ResetButton,
  Row,
  Segmented,
  Slider,
  Toggle,
  Select,
} from "./controls";
import { RevealedSetting, settingDomId } from "./settingsContext";
import { imageFormatLabel, middleEllipsis } from "./backgroundFormat";

export function AppearancePage({
  appearance,
}: {
  appearance: AppearanceSettings;
}) {
  const { t } = useLocale();
  const { theme, glass, layout } = appearance;
  const percent = Math.round(glass.opacity * 100);
  const glassDisabled = useColorScheme() === "light";
  // The inset workspace takes its colours from the workspace theme and has a
  // fixed tint and blur, so the tint and translucency groups only belong to
  // the classic layout. Its one glass switch lives with the theme instead.
  const inset = glass.insetLayout;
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

      {isSettingVisible("sidebar-opacity", visibility) ? (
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
              description={t(
                "settings.appearance.main_pane_glass.description",
              )}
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
      ) : null}

      <ChatBackgroundCard appearance={appearance} />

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
    </>
  );
}

const CHAT_BACKGROUND_TABS = [
  { id: "image", label: "settings.appearance.chat_background.tab.image" },
  { id: "effects", label: "settings.appearance.chat_background.tab.effects" },
  { id: "profiles", label: "settings.appearance.chat_background.tab.profiles" },
] as const;

type ChatBackgroundTab = (typeof CHAT_BACKGROUND_TABS)[number]["id"];

/** Without a background there is nothing to tune, but saved profiles still
 * have to be reachable so one can be applied. */
const PROFILES_TAB_ONLY = CHAT_BACKGROUND_TABS.filter(
  (entry) => entry.id === "profiles",
);

function ChatBackgroundTabBar({
  tabs,
  tab,
  onChange,
}: {
  tabs: readonly { id: ChatBackgroundTab; label: LocaleKey }[];
  tab: ChatBackgroundTab;
  onChange: (tab: ChatBackgroundTab) => void;
}) {
  const { t } = useLocale();
  const select = (index: number) => {
    const next = tabs[(index + tabs.length) % tabs.length];
    onChange(next.id);
    requestAnimationFrame(() =>
      document.getElementById(`chat-background-tab-${next.id}`)?.focus(),
    );
  };

  return (
    <div
      role="tablist"
      aria-label={t("settings.appearance.chat_background.tabs.label")}
      className="flex items-center gap-4 border-b border-content/5 px-4"
    >
      {tabs.map(({ id, label }, index) => (
        <button
          key={id}
          id={`chat-background-tab-${id}`}
          type="button"
          role="tab"
          aria-selected={tab === id}
          aria-controls={settingDomId(`chat-background-panel-${id}`)}
          tabIndex={tab === id ? 0 : -1}
          onClick={() => onChange(id)}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight") {
              event.preventDefault();
              select(index + 1);
            } else if (event.key === "ArrowLeft") {
              event.preventDefault();
              select(index - 1);
            } else if (event.key === "Home") {
              event.preventDefault();
              select(0);
            } else if (event.key === "End") {
              event.preventDefault();
              select(tabs.length - 1);
            }
          }}
          className={`relative flex h-9 items-center text-[12px] leading-none ${
            tab === id ? "text-content" : "text-content/50 hover:text-content"
          }`}
        >
          {t(label)}
          {tab === id ? (
            <span className="absolute inset-x-0 bottom-0 h-0.5 bg-content" />
          ) : null}
        </button>
      ))}
    </div>
  );
}

export function ChatBackgroundCard({
  appearance,
}: {
  appearance: AppearanceSettings;
}) {
  const { t } = useLocale();
  const { background } = appearance;
  const src = chatBackgroundSrc(background.path);
  const hasImage = Boolean(background.path && src);
  const hasSource = background.source.kind !== "none";
  const sourceCss = backgroundSourceCss(background.source);
  const emptyVisibility = Math.round(background.emptyOpacity * 100);
  const sessionVisibility = Math.round(background.sessionOpacity * 100);
  const composerFade = Math.round(background.fade * 100);
  const scopeChanged = background.scope !== CHAT_BACKGROUND_SCOPE_DEFAULT;
  const fixedChanged =
    background.fixedOnSplit !== CHAT_BACKGROUND_FIXED_ON_SPLIT_DEFAULT;
  const applicationChanged = scopeChanged || fixedChanged;
  const composerChanged =
    composerFade !== Math.round(CHAT_BACKGROUND_FADE_DEFAULT * 100);
  const visibilityChanged =
    emptyVisibility !==
      Math.round(CHAT_BACKGROUND_EMPTY_OPACITY_DEFAULT * 100) ||
    sessionVisibility !==
      Math.round(CHAT_BACKGROUND_SESSION_OPACITY_DEFAULT * 100);
  const busy = background.busy;
  const fileName = background.path ? basename(background.path) : "";
  const [previewMode, setPreviewMode] = useState<"image" | "empty" | "session">(
    hasImage ? "image" : "empty",
  );
  const previewEffectSrc = useChatBackgroundPreviewEffect(
    src,
    background.effect,
    background.adjust,
    background.effectParams,
  );
  const imageSize = useImageSize(src);
  const format = imageFormatLabel(fileName);
  const fileMeta = [
    format,
    imageSize ? `${imageSize.width} × ${imageSize.height}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const pane = useChatPaneMetrics();
  const [tab, setTab] = useState<ChatBackgroundTab>(() =>
    hasSource ? "image" : "profiles",
  );
  const visibleTabs = hasSource ? CHAT_BACKGROUND_TABS : PROFILES_TAB_ONLY;
  const revealed = useContext(RevealedSetting);
  useEffect(() => {
    const panel = CHAT_BACKGROUND_TABS.find(
      ({ id }) => revealed === `chat-background-panel-${id}`,
    );
    if (!panel || !visibleTabs.some((entry) => entry.id === panel.id)) return;
    setTab(panel.id);
    const frame = requestAnimationFrame(() => {
      document
        .getElementById(settingDomId(`chat-background-panel-${panel.id}`))
        ?.scrollIntoView?.({ block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [revealed, visibleTabs]);
  useEffect(() => {
    if (!visibleTabs.some((entry) => entry.id === tab)) setTab("profiles");
  }, [tab, visibleTabs]);
  useEffect(() => {
    if (tab === "effects") setPreviewMode("empty");
    else if (hasImage) setPreviewMode("image");
  }, [background.path, hasImage, tab]);
  const previewAlt = imageSize
    ? t("settings.appearance.chat_background.preview.image_alt", {
        name: fileName,
        width: imageSize.width,
        height: imageSize.height,
      })
    : t("settings.appearance.chat_background.preview.image_alt_pending", {
        name: fileName,
      });

  return (
    <Group
      id="chat-background"
      title={t("settings.appearance.chat_background.title")}
      description={t("settings.appearance.chat_background.description")}
    >
      <div className="border-b border-content/5 p-4 last:border-b-0">
        <div className="overflow-hidden rounded-lg border border-content/10">
          {hasSource ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-content/5 px-3 py-2">
                <span className="text-[11px] font-medium text-content/50">
                  {t("settings.appearance.chat_background.preview.label")}
                </span>
                <Segmented
                  label={t(
                    "settings.appearance.chat_background.preview.selector",
                  )}
                  value={previewMode}
                  options={[
                    ...(hasImage
                      ? [
                          {
                            value: "image" as const,
                            label: t(
                              "settings.appearance.chat_background.preview.full",
                            ),
                          },
                        ]
                      : []),
                    {
                      value: "empty",
                      label: t(
                        "settings.appearance.chat_background.preview.empty",
                        { percent: emptyVisibility },
                      ),
                    },
                    {
                      value: "session",
                      label: t(
                        "settings.appearance.chat_background.preview.session",
                        { percent: sessionVisibility },
                      ),
                    },
                  ]}
                  onChange={setPreviewMode}
                />
              </div>
              <div
                className={
                  background.effect === "gradient-blur" &&
                  previewMode !== "image"
                    ? "bg-background-base"
                    : undefined
                }
                data-chat-bg-preview
              >
                <ChatBackgroundPreview
                  mode={previewMode}
                  original={hasImage ? (src ?? undefined) : undefined}
                  originalAlt={hasImage ? previewAlt : undefined}
                  imageSize={imageSize}
                  chatAspect={pane.aspect}
                  paneWidth={pane.width}
                  paneHeight={pane.height}
                  emptyOpacity={background.emptyOpacity}
                  sessionOpacity={background.sessionOpacity}
                  image={previewEffectSrc ?? (hasImage ? undefined : sourceCss ?? undefined)}
                  effect={background.effect}
                  layout={background.layout}
                  adjust={background.adjust}
                />
                {hasImage && previewMode === "image" ? (
                  <div className="flex items-start gap-1.5 border-t border-content/5 px-3 py-1.5 text-[11px] leading-relaxed text-content/45">
                    <span
                      aria-hidden
                      className="mt-px grid size-3.5 shrink-0 place-items-center rounded-full border border-content/15 text-[9px] leading-none"
                    >
                      i
                    </span>
                    <span>
                      {t(
                        "settings.appearance.chat_background.preview.frame_help",
                      )}
                    </span>
                  </div>
                ) : null}
              </div>
            </>
          ) : (
            <div className="p-3">
              <div className="flex flex-wrap items-center gap-3">
                <span
                  aria-hidden
                  className="grid size-8 shrink-0 place-items-center rounded-md border border-content/10 text-content/50"
                >
                  <ImagePlus aria-hidden className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-medium text-content/75">
                    {t("settings.appearance.chat_background.presets.title")}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-content/45">
                    {t(
                      "settings.appearance.chat_background.presets.description",
                    )}
                  </p>
                </div>
                <SecondaryButton
                  emphasis
                  onClick={() => void background.onChoose()}
                  disabled={busy}
                >
                  {busy ? (
                    <Loader className="size-3.5 animate-spin" aria-hidden />
                  ) : (
                    <ImagePlus className="size-3.5" aria-hidden />
                  )}
                  {t("settings.appearance.chat_background.choose")}
                </SecondaryButton>
              </div>
            </div>
          )}
        </div>
        {background.error ? (
          <p role="alert" className="mt-2 text-[12px] text-red-400">
            {background.error}
          </p>
        ) : null}
      </div>
      {hasSource ? (
        <ChatBackgroundTabBar tabs={visibleTabs} tab={tab} onChange={setTab} />
      ) : (
        <div className="border-b border-content/5 px-4 pt-4 pb-2.5">
          <h3
            id="chat-background-profiles-heading"
            className="text-[12px] font-medium text-content/70"
          >
            {t("settings.appearance.chat_background.tab.profiles")}
          </h3>
          <p className="mt-1 text-[12px] leading-relaxed text-content/45">
            {t(
              "settings.appearance.chat_background.profiles.section_description",
            )}
          </p>
        </div>
      )}
      <div
        className="max-h-[min(60vh,26rem)] overflow-y-auto overscroll-contain"
        data-chat-bg-scroll
      >
        {hasSource ? (
          <>
            <div
              id={settingDomId("chat-background-panel-image")}
              data-setting-id="chat-background-panel-image"
              role="tabpanel"
              aria-labelledby="chat-background-tab-image"
              hidden={tab !== "image"}
              className={
                hasImage
                  ? "xl:grid xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]"
                  : undefined
              }
            >
              {hasImage ? (
                <>
                  <div className="settings-row flex flex-wrap items-center gap-3 border-b border-content/5 px-4 py-3.5 xl:col-start-2 xl:row-start-1 xl:border-l">
                    {src ? (
                      <img
                        src={src}
                        alt=""
                        width={36}
                        height={36}
                        className="size-9 shrink-0 rounded-md border border-content/10 object-cover"
                      />
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <div
                        className="truncate text-[13px] font-medium text-content"
                        title={fileName}
                      >
                        {middleEllipsis(fileName)}
                      </div>
                      {fileMeta ? (
                        <div className="mt-0.5 text-[12px] text-content/45">
                          {fileMeta}
                        </div>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <SecondaryButton
                        emphasis
                        onClick={() => void background.onChoose()}
                        disabled={busy}
                      >
                        {busy ? (
                          <Loader
                            className="size-3.5 animate-spin"
                            aria-hidden
                          />
                        ) : null}
                        {t("settings.appearance.chat_background.change")}
                      </SecondaryButton>
                      <SecondaryButton
                        onClick={() => void background.onClear()}
                        disabled={busy}
                        danger
                      >
                        {t("settings.appearance.chat_background.remove")}
                      </SecondaryButton>
                    </div>
                  </div>
                  <div className="xl:col-start-1 xl:row-start-1 xl:row-span-2">
                    <ChatBackgroundFramingControls
                      src={src}
                      imageSize={imageSize}
                      chatAspect={pane.aspect}
                      paneWidth={pane.width}
                      paneHeight={pane.height}
                      layout={background.layout}
                      onZoom={background.onZoom}
                      onFocal={background.onFocal}
                    />
                  </div>
                </>
              ) : null}
              {hasImage ? null : (
                <Row label={t("settings.appearance.chat_background.title")}>
                  <SecondaryButton
                    onClick={() => background.onSource({ kind: "none" })}
                    disabled={busy}
                    danger
                  >
                    {t("settings.appearance.chat_background.remove")}
                  </SecondaryButton>
                  <SecondaryButton
                    onClick={() => void background.onChoose()}
                    disabled={busy}
                  >
                    {busy ? (
                      <Loader className="size-3.5 animate-spin" aria-hidden />
                    ) : null}
                    {t("settings.appearance.chat_background.choose")}
                  </SecondaryButton>
                </Row>
              )}
              <div
                className={
                  hasImage
                    ? "xl:col-start-2 xl:row-start-2 xl:border-l xl:border-content/5"
                    : undefined
                }
              >
                <CardSection
                title={t(
                  "settings.appearance.chat_background.section.application",
                )}
                action={
                  <ResetButton
                    label={t("settings.appearance.chat_background.restore")}
                    ariaLabel={t(
                      "settings.appearance.chat_background.restore.aria",
                      {
                        section: t(
                          "settings.appearance.chat_background.section.application",
                        ),
                      },
                    )}
                    onClick={() => {
                      background.onScope(CHAT_BACKGROUND_SCOPE_DEFAULT);
                      background.onFixedOnSplit(
                        CHAT_BACKGROUND_FIXED_ON_SPLIT_DEFAULT,
                      );
                    }}
                    disabled={!applicationChanged}
                  />
                }
              >
                <Row
                  label={t("settings.appearance.chat_background.scope.label")}
                  description={t(
                    "settings.appearance.chat_background.scope.description",
                  )}
                >
                  <Segmented
                    label={t(
                      "settings.appearance.chat_background.scope.selector",
                    )}
                    value={background.scope}
                    options={[
                      {
                        value: "empty",
                        label: t(
                          "settings.appearance.chat_background.scope.empty",
                        ),
                      },
                      {
                        value: "all",
                        label: t(
                          "settings.appearance.chat_background.scope.all",
                        ),
                      },
                    ]}
                    onChange={background.onScope}
                  />
                </Row>
                <Row
                  label={t(
                    "settings.appearance.chat_background.fixed_split.label",
                  )}
                  description={t(
                    "settings.appearance.chat_background.fixed_split.description",
                  )}
                >
                  <Toggle
                    label={t(
                      "settings.appearance.chat_background.fixed_split.toggle",
                    )}
                    on={background.fixedOnSplit}
                    onChange={background.onFixedOnSplit}
                  />
                </Row>
                </CardSection>
              </div>
            </div>
            <div
              id={settingDomId("chat-background-panel-effects")}
              data-setting-id="chat-background-panel-effects"
              role="tabpanel"
              aria-labelledby="chat-background-tab-effects"
              hidden={tab !== "effects"}
            >
              <ChatBackgroundAdjustControls
                adjust={background.adjust}
                onAdjust={background.onAdjust}
                onAdjustStart={background.onAdjustStart}
                onAdjustEnd={background.onAdjustEnd}
              />
              <CardSection
                title={t(
                  "settings.appearance.chat_background.section.visibility",
                )}
                action={
                  <ResetButton
                    label={t("settings.appearance.chat_background.restore")}
                    ariaLabel={t(
                      "settings.appearance.chat_background.restore.aria",
                      {
                        section: t(
                          "settings.appearance.chat_background.section.visibility",
                        ),
                      },
                    )}
                    onClick={() => {
                      background.onEmptyOpacity(
                        Math.round(CHAT_BACKGROUND_EMPTY_OPACITY_DEFAULT * 100),
                      );
                      background.onSessionOpacity(
                        Math.round(
                          CHAT_BACKGROUND_SESSION_OPACITY_DEFAULT * 100,
                        ),
                      );
                    }}
                    disabled={!visibilityChanged}
                  />
                }
              >
                <Row
                  label={t(
                    "settings.appearance.chat_background.empty_visibility.label",
                  )}
                  description={t(
                    "settings.appearance.chat_background.empty_visibility.description",
                  )}
                >
                  <Slider
                    label={t(
                      "settings.appearance.chat_background.empty_visibility.slider",
                    )}
                    value={emptyVisibility}
                    display={`${emptyVisibility}%`}
                    min={Math.round(CHAT_BACKGROUND_OPACITY_MIN * 100)}
                    max={Math.round(CHAT_BACKGROUND_OPACITY_MAX * 100)}
                    onChange={background.onEmptyOpacity}
                    editable
                    unit="%"
                    valueLabel={t("settings.appearance.chat_background.value", {
                      label: t(
                        "settings.appearance.chat_background.empty_visibility.label",
                      ),
                    })}
                  />
                </Row>
                <Row
                  label={t(
                    "settings.appearance.chat_background.session_visibility.label",
                  )}
                  description={t(
                    "settings.appearance.chat_background.session_visibility.description",
                  )}
                >
                  <Slider
                    label={t(
                      "settings.appearance.chat_background.session_visibility.slider",
                    )}
                    value={sessionVisibility}
                    display={`${sessionVisibility}%`}
                    min={Math.round(CHAT_BACKGROUND_OPACITY_MIN * 100)}
                    max={Math.round(CHAT_BACKGROUND_OPACITY_MAX * 100)}
                    onChange={background.onSessionOpacity}
                    editable
                    unit="%"
                    valueLabel={t("settings.appearance.chat_background.value", {
                      label: t(
                        "settings.appearance.chat_background.session_visibility.label",
                      ),
                    })}
                  />
                </Row>
              </CardSection>
              <CardSection
                title={t("settings.appearance.chat_background.section.effect")}
                action={
                  <ResetButton
                    label={t("settings.appearance.chat_background.restore")}
                    ariaLabel={t(
                      "settings.appearance.chat_background.restore.aria",
                      {
                        section: t(
                          "settings.appearance.chat_background.section.effect",
                        ),
                      },
                    )}
                    onClick={() => background.onEffect("none")}
                    disabled={background.effect === "none"}
                  />
                }
              >
                <Row
                  label={t("settings.appearance.chat_background.effect.label")}
                  description={newThreadBackgroundEffectDescription(
                    background.effect,
                    t,
                  )}
                >
                  <Segmented
                    label={t(
                      "settings.appearance.chat_background.effect.selector",
                    )}
                    value={background.effect}
                    options={NEW_THREAD_BACKGROUND_EFFECTS.filter(
                      (effect) =>
                        hasImage ||
                        effect === "none" ||
                        effect === "gradient-blur",
                    ).map((effect) => ({
                      value: effect,
                      label: newThreadBackgroundEffectLabel(effect, t),
                    }))}
                    onChange={background.onEffect}
                    optionIdPrefix="new-thread-background-effect"
                  />
                </Row>
                <EffectParamsControls
                  effect={background.effect}
                  params={background.effectParams}
                  onChange={background.onEffectParam}
                  onStart={background.onEffectParamStart}
                  onEnd={background.onEffectParamEnd}
                />
              </CardSection>
              <CardSection
                title={t(
                  "settings.appearance.chat_background.section.composer",
                )}
                action={
                  <ResetButton
                    label={t("settings.appearance.chat_background.restore")}
                    ariaLabel={t(
                      "settings.appearance.chat_background.restore.aria",
                      {
                        section: t(
                          "settings.appearance.chat_background.section.composer",
                        ),
                      },
                    )}
                    onClick={() =>
                      background.onFade(
                        Math.round(CHAT_BACKGROUND_FADE_DEFAULT * 100),
                      )
                    }
                    disabled={!composerChanged}
                  />
                }
              >
                <Row
                  label={t(
                    "settings.appearance.chat_background.composer_fade.label",
                  )}
                  description={t(
                    "settings.appearance.chat_background.composer_fade.description",
                  )}
                >
                  <Slider
                    label={t(
                      "settings.appearance.chat_background.composer_fade.slider",
                    )}
                    value={composerFade}
                    display={`${composerFade}%`}
                    min={0}
                    max={100}
                    onChange={background.onFade}
                    editable
                    unit="%"
                    valueLabel={t("settings.appearance.chat_background.value", {
                      label: t(
                        "settings.appearance.chat_background.composer_fade.label",
                      ),
                    })}
                  />
                </Row>
              </CardSection>
            </div>
          </>
        ) : null}
        <div
          id={settingDomId("chat-background-panel-profiles")}
          data-setting-id="chat-background-panel-profiles"
          role={hasSource ? "tabpanel" : "region"}
          aria-labelledby={
            hasSource
              ? "chat-background-tab-profiles"
              : "chat-background-profiles-heading"
          }
          hidden={hasSource ? tab !== "profiles" : undefined}
        >
          <ProfilesTab
            onApplied={background.reload}
            hasBackground={hasSource}
          />
        </div>
      </div>
    </Group>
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

const ACCENT_COLOR_PRESETS = [
  "#4da3f5",
  "#8b5cf6",
  "#ec4899",
  "#ef4444",
  "#f59e0b",
  "#10b981",
] as const;

function AccentColorPicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const colorIndex = value
    ? ACCENT_COLOR_PRESETS.findIndex((preset) => preset === value)
    : -1;
  const presetIndex = value == null ? 0 : colorIndex >= 0 ? colorIndex + 1 : -1;

  return (
    <div ref={root} className="w-48">
      <ColorSwatchRow
        colors={["var(--color-content)", ...ACCENT_COLOR_PRESETS]}
        labels={[
          t("settings.appearance.diff_palette.default"),
          t("settings.accent.blue"),
          t("settings.accent.violet"),
          t("settings.accent.pink"),
          t("settings.accent.red"),
          t("settings.accent.orange"),
          t("settings.accent.green"),
        ]}
        colorIndex={presetIndex >= 0 ? presetIndex : undefined}
        customColor={presetIndex < 0 ? (value ?? undefined) : undefined}
        customPickerOpen={open}
        onPickIndex={(index) => {
          setOpen(false);
          onChange(
            index === 0
              ? ACCENT_COLOR_DEFAULT
              : (ACCENT_COLOR_PRESETS[index - 1] ?? ACCENT_COLOR_PRESETS[0]),
          );
        }}
        onToggleCustom={() => setOpen((current) => !current)}
      />
      {open ? (
        <Popover
          anchor={root}
          side="bottom"
          align="end"
          width={248}
          onDismiss={() => setOpen(false)}
          className="bg-background-base p-2"
        >
          <div className="mb-2 flex items-center justify-between px-0.5">
            <span className="text-[11px] font-medium text-content/55">
              {t("picker.color.custom")}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded px-1 py-0.5 text-[11px] text-content/45 hover:bg-content/5 hover:text-content focus-visible:outline-2 focus-visible:outline-accent"
            >
              {t("settings.common.close")}
            </button>
          </div>
          <ColorPickerPopover
            bare
            value={value ?? ACCENT_COLOR_PRESETS[0]}
            onChange={onChange}
          />
        </Popover>
      ) : null}
    </div>
  );
}
