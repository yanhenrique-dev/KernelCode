import { useContext, useEffect, useState } from "react";
import { basename } from "../../../platform/tauri/fs";
import { useLocale } from "../../../shared/lib/locale";
import {
  CHAT_BACKGROUND_EMPTY_OPACITY_DEFAULT,
  CHAT_BACKGROUND_FADE_DEFAULT,
  CHAT_BACKGROUND_FIXED_ON_SPLIT_DEFAULT,
  CHAT_BACKGROUND_SCOPE_DEFAULT,
  CHAT_BACKGROUND_SESSION_OPACITY_DEFAULT,
  chatBackgroundSrc,
} from "../model/appearance";
import { backgroundSourceCss } from "../model/chatBackground/sources";
import type { AppearanceSettings } from "./appearanceSettings";
import { imageFormatLabel } from "./backgroundFormat";
import {
  CHAT_BACKGROUND_TABS,
  PROFILES_TAB_ONLY,
  type ChatBackgroundTab,
} from "./ChatBackgroundTabBar";
import { useChatPaneMetrics, useImageSize } from "./useChatBackgroundPreview";
import { useChatBackgroundPreviewEffect } from "./useChatBackgroundPreviewEffect";
import { RevealedSetting, settingDomId } from "./settingsContext";

/** Local view state for the chat background card: which tab is open, which
 * preview is selected, and the derived size and labels. */
export function useChatBackgroundCardState(
  background: AppearanceSettings["background"],
) {
  const { t } = useLocale();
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
  const fileMeta = [
    imageFormatLabel(fileName),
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

  return {
    src,
    hasImage,
    hasSource,
    sourceCss,
    emptyVisibility,
    sessionVisibility,
    composerFade,
    applicationChanged,
    composerChanged,
    visibilityChanged,
    busy: background.busy,
    fileName,
    previewMode,
    setPreviewMode,
    previewEffectSrc,
    imageSize,
    fileMeta,
    pane,
    tab,
    setTab,
    visibleTabs,
    previewAlt,
  };
}

export type ChatBackgroundCardState = ReturnType<
  typeof useChatBackgroundCardState
>;
