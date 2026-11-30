import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "../../src/styles/index.css";
import {
  applyChatBackground,
  applyThemePreference,
} from "../../src/features/settings/model/appearance";
import {
  ChatBackgroundPreview,
  type ChatBackgroundPreviewMode,
} from "../../src/features/settings/ui/ChatBackgroundPreview";
import { ChatBackgroundFramingControls } from "../../src/features/settings/ui/ChatBackgroundImageControls";
import { useChatPaneMetrics, useImageSize } from "../../src/features/settings/ui/useChatBackgroundPreview";
import {
  BACKGROUND_LAYOUT_DEFAULT,
  type BackgroundLayout,
} from "../../src/features/settings/model/chatBackground/layout";
import type { BackgroundSource } from "../../src/features/settings/model/chatBackground/config";
import { Segmented } from "../../src/features/settings/ui/controls";
import { useLocale } from "../../src/shared/lib/locale";

const IMAGES = {
  landscape: { path: "/fixture/bg-landscape.svg", width: 1600, height: 900 },
  portrait: { path: "/fixture/bg-portrait.svg", width: 900, height: 1600 },
  panorama: { path: "/fixture/bg-panorama.svg", width: 2100, height: 900 },
  square: { path: "/fixture/bg-square.svg", width: 1000, height: 1000 },
} as const;

type ImageName = keyof typeof IMAGES;

// Keep the fixture URL out of Vite's asset inlining, which would corrupt the
// revision query the real `chatBackgroundSrc` appends.
const imageUrl = (name: ImageName) =>
  `/tests/browser/fixtures/bg-${name}.svg`;

Object.assign(window, {
  __TAURI_INTERNALS__: {
    metadata: {
      currentWindow: { label: "main" },
      currentWebview: { label: "main" },
    },
    transformCallback: () => 0,
    convertFileSrc: (path: string) => {
      const match = /^\/fixture\/bg-([a-z]+)\.svg$/.exec(path);
      return match ? imageUrl(match[1] as ImageName) : path;
    },
    invoke: async () => null,
  },
  workspaceInvoke: async () => null,
  __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
});

localStorage.setItem("kernelcode.locale", "en");
applyThemePreference("dark");

function rect(element: Element | null) {
  if (!element) return null;
  const box = element.getBoundingClientRect();
  return {
    left: Math.round(box.left * 100) / 100,
    top: Math.round(box.top * 100) / 100,
    width: Math.round(box.width * 100) / 100,
    height: Math.round(box.height * 100) / 100,
    aspect: box.height > 0 ? box.width / box.height : 0,
  };
}

function App() {
  const { t } = useLocale();
  const [image, setImage] = useState<ImageName>("landscape");
  const [width, setWidth] = useState(600);
  const [mode, setMode] = useState<ChatBackgroundPreviewMode>("image");
  const [layout, setLayout] = useState<BackgroundLayout>(
    BACKGROUND_LAYOUT_DEFAULT,
  );
  const source: BackgroundSource = {
    kind: "image",
    path: IMAGES[image].path,
  };
  const src = imageUrl(image);
  const imageSize = useImageSize(src);
  const pane = useChatPaneMetrics();

  useEffect(() => {
    applyChatBackground(source);
  }, [image]);

  useEffect(() => {
    Object.assign(window, {
      chatBgHarness: {
        setImage,
        setWidth,
        setMode,
        setLayout: (patch: Partial<BackgroundLayout>) =>
          setLayout((current) => ({ ...current, ...patch })),
        setTheme: (theme: "light" | "dark") => applyThemePreference(theme),
        measure: () => {
          const stage = rect(
            document.querySelector("[data-chat-bg-stage]"),
          );
          const frame = rect(
            document.querySelector("[data-chat-bg-frame]"),
          );
          const chat = rect(document.querySelector("[data-chat-bg-chat]"));
          const img = rect(document.querySelector("[data-chat-bg-stage] img"));
          return {
            state: {
              image,
              width,
              mode,
              layout,
              imageSize,
              scrollWidth: document.documentElement.scrollWidth,
            },
            stage,
            frame,
            chat,
            img,
            pad: rect(document.querySelector("[data-focal-pad]")),
            padFrame: rect(document.querySelector("[data-focal-frame]")),
            padImg: rect(document.querySelector("[data-focal-pad] img")),
          };
        },
      },
    });
  }, [image, width, mode, layout, imageSize]);

  return (
    <div className="min-h-screen bg-background-base p-6 text-content">
      <div style={{ width }} data-card>
        <div className="overflow-hidden rounded-lg border border-content/10">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-content/5 px-3 py-2">
            <span className="text-[11px] font-medium text-content/50">
              {t("settings.appearance.chat_background.preview.label")}
            </span>
            <Segmented
              label={t("settings.appearance.chat_background.preview.selector")}
              value={mode}
              options={[
                {
                  value: "image",
                  label: t("settings.appearance.chat_background.preview.full"),
                },
                {
                  value: "empty",
                  label: t("settings.appearance.chat_background.preview.empty", {
                    percent: 42,
                  }),
                },
                {
                  value: "session",
                  label: t(
                    "settings.appearance.chat_background.preview.session",
                    { percent: 36 },
                  ),
                },
              ]}
              onChange={setMode}
            />
          </div>
          <div data-chat-bg-preview>
            <ChatBackgroundPreview
              mode={mode}
              original={src}
              originalAlt={t(
                "settings.appearance.chat_background.preview.image_alt",
                {
                  name: `${image}.svg`,
                  width: imageSize?.width ?? 0,
                  height: imageSize?.height ?? 0,
                },
              )}
              imageSize={imageSize}
              chatAspect={pane.aspect}
              paneWidth={pane.width}
              paneHeight={pane.height}
              emptyOpacity={0.42}
              sessionOpacity={0.36}
              effect="none"
              layout={layout}
            />
          </div>
        </div>
      </div>
      <div style={{ width }} data-framing>
        <ChatBackgroundFramingControls
          src={src}
          imageSize={imageSize}
          chatAspect={pane.aspect}
          paneWidth={pane.width}
          paneHeight={pane.height}
          layout={layout}
          onZoom={(percent) =>
            setLayout((current) => ({ ...current, zoom: percent / 100 }))
          }
          onFocal={(focal) =>
            setLayout((current) => ({ ...current, focal }))
          }
        />
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
