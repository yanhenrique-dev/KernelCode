import { useEffect, useState, type CSSProperties } from "react";
import { useLocale } from "../../../shared/lib/locale";
import type { NewThreadBackgroundEffect } from "../model/appearance";
import {
  cssAdjustPropertiesForEffect,
  type RenderAdjust,
} from "../model/chatBackground/adjust";
import type { BackgroundAdjust } from "../model/chatBackground/config";
import {
  visibleRegion,
  type ImageSize,
} from "../model/chatBackground/geometry";
import {
  chatBackgroundLayoutStyle,
  type BackgroundLayout,
} from "../model/chatBackground/layout";
import { gradientBlurCssVars } from "../model/chatBackground/effectParams";
import { GradientBlurBackground } from "./GradientBlurBackground";

export type ChatBackgroundPreviewMode = "image" | "empty" | "session";

/** Values that are already CSS images; everything else is a file URL. */
const CSS_IMAGE_VALUE = /^(url\(|(?:linear|radial|conic)-gradient\()/i;

/**
 * The single preview used by the settings card and both background dialogs.
 * `image` shows the untouched file with the chat frame on top; the other modes
 * read the artwork already applied to the document.
 */
export function ChatBackgroundPreview({
  mode = "empty",
  original,
  originalAlt,
  imageSize,
  chatAspect = 1.6,
  paneWidth = 1600,
  paneHeight = 1000,
  stageHeight = "16rem",
  emptyOpacity = 0.42,
  sessionOpacity = emptyOpacity,
  image,
  effect,
  layout,
  adjust,
  effectParams,
}: {
  mode?: ChatBackgroundPreviewMode;
  /** Untouched image URL, shown whole in `image` mode. */
  original?: string;
  originalAlt?: string;
  imageSize?: ImageSize | null;
  chatAspect?: number;
  paneWidth?: number;
  paneHeight?: number;
  stageHeight?: string;
  emptyOpacity?: number;
  sessionOpacity?: number;
  image?: string;
  effect: NewThreadBackgroundEffect;
  layout?: BackgroundLayout;
  adjust?: BackgroundAdjust | RenderAdjust;
  effectParams?: Record<string, number | string>;
}) {
  const { t } = useLocale();
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [original]);

  if (mode === "image" && original) {
    const region = imageSize
      ? visibleRegion({
          imageWidth: imageSize.width,
          imageHeight: imageSize.height,
          boxAspect: chatAspect,
          boxWidth: paneWidth,
          boxHeight: paneHeight,
          fit: layout?.fit ?? "cover",
          zoom: layout?.zoom ?? 1,
          focal: layout?.focal ?? { x: 0.5, y: 0.5 },
        })
      : null;
    return (
      <div
        className="flex w-full items-center justify-center"
        style={{ height: stageHeight }}
        data-chat-bg-stage="image"
      >
        {failed ? (
          <span className="px-3 text-center text-[11px] text-content/40">
            {t("settings.appearance.chat_background.preview.unavailable")}
          </span>
        ) : (
          <div className="chat-background-checker relative inline-block overflow-hidden rounded-md">
            <img
              src={original}
              alt={originalAlt ?? ""}
              width={imageSize?.width}
              height={imageSize?.height}
              decoding="async"
              onError={() => setFailed(true)}
              className="block h-auto w-auto max-w-full object-contain"
              style={{ maxHeight: stageHeight }}
            />
            {region ? (
              <div
                aria-hidden
                data-chat-bg-frame
                className="pointer-events-none absolute border border-white/90"
                style={{
                  left: `${region.x * 100}%`,
                  top: `${region.y * 100}%`,
                  width: `${region.width * 100}%`,
                  height: `${region.height * 100}%`,
                  boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.55)",
                }}
              >
                <span className="absolute top-1 left-1 rounded-[3px] bg-black/60 px-1 py-0.5 text-[9px] leading-none font-medium text-white">
                  {t("settings.appearance.chat_background.preview.frame")}
                </span>
              </div>
            ) : null}
          </div>
        )}
      </div>
    );
  }

  const style = {
    ...(image
      ? {
          "--chat-background-image": CSS_IMAGE_VALUE.test(image)
            ? image
            : `url(${JSON.stringify(image)})`,
        }
      : {}),
    ...chatBackgroundLayoutStyle(layout),
    ...cssAdjustPropertiesForEffect(effect, adjust),
    ...gradientBlurCssVars(effect, effectParams),
  } as CSSProperties;
  const opacity = mode === "session" ? sessionOpacity : emptyOpacity;

  return (
    <div
      className="flex w-full items-center justify-center"
      style={{ height: stageHeight }}
      data-chat-bg-stage="chat"
    >
      <div
        className="relative overflow-hidden"
        data-chat-bg-chat
        style={{
          width: `min(100%, calc(${stageHeight} * ${chatAspect}))`,
          aspectRatio: String(chatAspect),
        }}
      >
        <div
          aria-hidden
          className="chat-background-preview relative isolate size-full"
        >
          {effect === "gradient-blur" ? (
            <GradientBlurBackground
              className="gradient-blur-preview absolute inset-0"
              style={{ ...style, opacity }}
            />
          ) : (
            <div
              className="chat-background-fade relative size-full overflow-hidden"
              style={{ ...style, opacity }}
            >
              <div className="chat-background-artwork" />
              <div className="chat-background-adjust" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
