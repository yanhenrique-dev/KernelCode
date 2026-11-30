import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { basename } from "../../../shared/lib/paths";
import { REMOTE_PATH_PREFIX } from "../../../shared/lib/remotePaths";
import { useLocale } from "../../../shared/lib/locale";
import { useFrameTheme } from "../../../shared/ui/frameTheme";
import {
  prepareHtmlPreview,
  releaseHtmlPreview,
} from "../data/htmlPreviewFrame";
import { openPreviewLink } from "../data/previewLink";
import { buildHtmlPreviewDocument, previewLinkUrl } from "../model/htmlPreview";

type Props = {
  path: string;
  source: string;
};

type FrameState =
  | { status: "loading" }
  | { status: "served"; url: string }
  | { status: "inline" };

const INLINE: FrameState = { status: "inline" };

/**
 * A file's HTML as a rendered page. A local file is served through the
 * `monofile` scheme so its relative CSS, scripts and images load from its
 * folder; a file on a connected machine keeps the self-contained fallback.
 *
 * The frame never gets `allow-same-origin`, so inline scripts run in an opaque
 * origin with no reach into the app, and the served policy keeps the page from
 * fetching data.
 */
export function HtmlFilePreview({ path, source }: Props) {
  const { t } = useLocale();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const theme = useFrameTheme();
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const remote = path.startsWith(REMOTE_PATH_PREFIX);
  const [state, setState] = useState<FrameState>(
    remote ? INLINE : { status: "loading" },
  );
  const [ready, setReady] = useState(false);

  // The served page carries the editor's own buffer, so a changed draft or a
  // reload from disk prepares a fresh preview.
  useEffect(() => {
    if (remote) {
      setState(INLINE);
      return;
    }
    let cancelled = false;
    let token: string | null = null;
    prepareHtmlPreview(path, source)
      .then((prepared) => {
        if (cancelled) {
          releaseHtmlPreview(prepared.token);
          return;
        }
        token = prepared.token;
        setReady(false);
        setState({ status: "served", url: prepared.url });
      })
      .catch(() => {
        // A local preview that cannot be prepared still renders inline.
        if (!cancelled) setState(INLINE);
      });
    return () => {
      cancelled = true;
      if (token) releaseHtmlPreview(token);
    };
  }, [path, source, remote]);

  const postTheme = useCallback(() => {
    frameRef.current?.contentWindow?.postMessage(
      { type: "kernelcode:theme", ...themeRef.current },
      "*",
    );
  }, []);
  useEffect(() => {
    postTheme();
  }, [postTheme, theme]);

  // Listen from the commit that inserts the frame, so a fast page's first
  // messages are not missed.
  useLayoutEffect(() => {
    const receive = (event: MessageEvent) => {
      const frame = frameRef.current;
      if (!frame || event.source !== frame.contentWindow) return;
      const data: unknown = event.data;
      if (
        typeof data === "object" &&
        data !== null &&
        "type" in data &&
        data.type === "kernelcode:ready"
      ) {
        postTheme();
        setReady(true);
        return;
      }
      const url = previewLinkUrl(
        event.data,
        true,
        document.activeElement === frame,
      );
      if (url) openPreviewLink(url);
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [postTheme]);

  const served = state.status === "served";
  const page = useMemo(
    () => (served ? undefined : buildHtmlPreviewDocument(source, theme)),
    [served, source, theme],
  );

  if (state.status === "loading") {
    return (
      <div
        role="status"
        className="grid h-full place-items-center text-[12px] text-content/45"
      >
        {t("preview.html.opening")}
      </div>
    );
  }

  return (
    <iframe
      ref={frameRef}
      data-html-preview={path}
      title={basename(path)}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      src={served ? state.url : undefined}
      srcDoc={page}
      onLoad={() => {
        if (served) {
          postTheme();
          // The served page reports ready from its bootstrap; the load event
          // also settles a page whose first message raced the listener.
          setReady(true);
        }
      }}
      // Hidden until the served page has the app theme, so a dark app never
      // flashes the blank white document a frame starts with.
      className="block h-full w-full border-0 transition-opacity duration-150 motion-reduce:transition-none"
      style={{ opacity: !served || ready ? 1 : 0, colorScheme: theme.scheme }}
    />
  );
}
