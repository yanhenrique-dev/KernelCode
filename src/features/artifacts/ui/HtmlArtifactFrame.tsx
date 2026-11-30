import { openUrl } from "../../../platform/tauri/opener";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrameTheme } from "../../../shared/ui/frameTheme";
import { htmlArtifactUrl } from "../data/artifacts";

const MIN_HEIGHT = 80;
const PLACEHOLDER_HEIGHT = 240;

/**
 * An `html` artifact in a sandboxed frame. It never gets allow-same-origin,
 * so the page runs in an opaque origin with no reach into the app, and its
 * served CSP stops it fetching anything. The frame fits the page's reported
 * height, so the reader around it does the scrolling.
 */
export function HtmlArtifactFrame({
  id,
  title,
  version,
}: {
  id: string;
  title: string;
  /** Changes when the artifact is saved, reloading the page. */
  version: number;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const theme = useFrameTheme();
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const [ready, setReady] = useState(false);
  const [contentHeight, setContentHeight] = useState<number | null>(null);
  const postTheme = () =>
    frameRef.current?.contentWindow?.postMessage(
      { type: "kernelcode:theme", ...themeRef.current },
      "*",
    );
  useEffect(postTheme, [theme]);
  useEffect(() => {
    setReady(false);
    setContentHeight(null);
  }, [version]);
  // Listen from the commit that inserts the frame, so a fast page's first
  // messages are not missed.
  useLayoutEffect(() => {
    const receive = (event: MessageEvent) => {
      const frame = frameRef.current;
      if (!frame || event.source !== frame.contentWindow) return;
      const data = event.data as { type?: unknown } | null;
      if (!data || typeof data !== "object") return;
      if (data.type === "kernelcode:ready") {
        postTheme();
        setReady(true);
      } else if (data.type === "kernelcode:height") {
        const height = (data as { height?: unknown }).height;
        if (typeof height === "number" && Number.isFinite(height))
          setContentHeight(Math.max(MIN_HEIGHT, Math.ceil(height)));
      } else if (data.type === "kernelcode:open-link") {
        const url = (data as { url?: unknown }).url;
        // Only a link the reader just clicked: the frame holds focus then.
        if (
          typeof url === "string" &&
          /^https?:\/\//i.test(url) &&
          document.activeElement === frame
        )
          void openUrl(url).catch(() => undefined);
      }
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, []);
  const height = contentHeight ?? PLACEHOLDER_HEIGHT;
  return (
    <iframe
      ref={frameRef}
      data-html-artifact={id}
      src={`${htmlArtifactUrl(id)}?v=${version}`}
      title={title}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      onLoad={() => {
        // Covers a theme change that landed while the page was loading.
        postTheme();
        setReady(true);
      }}
      // Hidden until the page has the theme, so a dark app never flashes the
      // blank white document a frame starts with.
      className="block w-full border-0 transition-opacity duration-150"
      style={{
        height,
        opacity: ready ? 1 : 0,
        colorScheme: ready ? theme.scheme : "light",
      }}
    />
  );
}
