import {
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Streamdown } from "streamdown";
import { useLocale } from "../../../shared/lib/locale";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import {
  LONG_REPLY_FRAME_MS,
  LONG_REPLY_TEXT_LIMIT,
  pacedRevealPreferred,
  settleWordFades,
  SMOOTH_REPLY_FRAME_MS,
  SMOOTH_REPLY_TEXT_LIMIT,
  useCadenceFade,
  usePacedText,
  useStreamedText,
  useWordFading,
  WORD_FADE_MS,
} from "./wordFade";
import { parseStreamingMarkdown } from "./streamingMarkdown";
import { TranscriptPacing, TranscriptVisibility } from "./transcriptVisibility";
import { usePacedReveal } from "../../settings/model/displayPrefs";
import { useResolvedVisualEffects } from "../../settings/data/visualEffects";
import {
  useStreamPresentation,
  type StreamMeasurement,
} from "../model/streamingPerformance";
import {
  FileOpenContext,
  LocalMediaContext,
  MarkdownCommit,
  RemoteMediaContext,
  type OpenFileFn,
} from "./AgentMarkdownContext";
import {
  DirectionalBlock,
  MARKDOWN_COMPONENTS,
} from "./AgentMarkdownComponents";
import { MarkdownFileMenu, useMarkdownFileMenu } from "./AgentMarkdownFileMenu";
import {
  MARKDOWN_PLUGINS,
  markdownRehypePlugins,
  markdownRemarkPlugins,
} from "./AgentMarkdownPlugins";
import { isAtxHeadingLine } from "../../files/model/markdownSource";

export const AgentMarkdown = memo(function AgentMarkdown({
  text,
  measurement,
  streaming,
  revealOnMount,
  className,
  cwd,
  onOpenFile,
  allowRemoteMedia,
  localMedia,
  hardBreaks,
  documentPath,
}: {
  text: string;
  measurement?: StreamMeasurement;
  streaming?: boolean;
  /** Pace newly arrived output even if it finished before its first paint. */
  revealOnMount?: boolean;
  className?: string;
  cwd?: string;
  onOpenFile?: OpenFileFn;
  allowRemoteMedia?: boolean;
  /** Show local images and videos the text links to, in place of the links. */
  localMedia?: boolean;
  /** Show a newline inside a block as a line break, as a document does (#591). */
  hardBreaks?: boolean;
  /**
   * The Markdown file this text is, which shows the images it refers to in its
   * project, `cwd`.
   */
  documentPath?: string;
}) {
  const {
    fileMenu,
    fileActionError,
    onFileContextMenu,
    onFileMenuPick,
    dismissFileMenu,
    dismissFileError,
  } = useMarkdownFileMenu({ cwd, onOpenFile });
  const fileOpen = useMemo(
    () => ({
      cwd,
      onOpenFile,
      onFileContextMenu,
      documentImages:
        documentPath && cwd ? { documentPath, root: cwd } : undefined,
    }),
    [cwd, onOpenFile, onFileContextMenu, documentPath],
  );
  const remarkPlugins = useMemo(() => markdownRemarkPlugins(cwd), [cwd]);
  const remoteMedia = !!allowRemoteMedia;
  const visible = useContext(TranscriptVisibility);
  const pace = useContext(TranscriptPacing);
  const pacingEnabled = usePacedReveal();
  const pacedReveal = pace && pacingEnabled && pacedRevealPreferred();
  const reducedEffects = useResolvedVisualEffects() === "reduced";
  const longReply = text.length > LONG_REPLY_TEXT_LIMIT;
  // The 16 ms cadence is for prose short enough that reparsing one block per
  // frame is cheap. Longer replies stay at 30 ms, very long at 80 ms, and the
  // software path keeps 30 ms because every commit is more expensive there.
  const frameMs = longReply
    ? LONG_REPLY_FRAME_MS
    : !reducedEffects && text.length <= SMOOTH_REPLY_TEXT_LIMIT
      ? SMOOTH_REPLY_FRAME_MS
      : undefined;
  // Both hooks keep their identity when the preference changes during a reply.
  const smooth = usePacedText(
    text,
    !!streaming,
    revealOnMount,
    visible && pacedReveal,
    frameMs,
  );
  const immediate = useStreamedText(
    text,
    !!streaming,
    revealOnMount,
    visible && !pacedReveal,
  );
  const paced = pacedReveal ? smooth : immediate;
  const presented = useStreamPresentation(measurement, text.length, visible);
  // Only instrumentation needs the expected block list outside Streamdown.
  // Feed that same list to its parser so measuring never doubles the parsing.
  const measuredBlocks = useMemo(
    () => (measurement ? parseStreamingMarkdown(paced.text) : undefined),
    [measurement, paced.text],
  );
  const parseBlocks = useCallback(
    (source: string) => measuredBlocks ?? parseStreamingMarkdown(source),
    [measuredBlocks],
  );
  const blockCommitted = useMemo(() => {
    if (!measuredBlocks) return null;
    const committed = new Set<number>();
    return (index: number, content: string) => {
      if (measuredBlocks[index] !== content) return;
      committed.add(index);
      if (committed.size === measuredBlocks.length)
        presented(paced.text.length);
    };
  }, [measuredBlocks, paced.text.length, presented]);
  const cadence = useCadenceFade(paced.text);
  const fadeMs = pacedReveal ? WORD_FADE_MS : cadence.durationMs;
  // With the reduced effects budget there is no per-word fade: the reveal
  // stays, but the thousands of spans (and the opacity work) go away.
  const fading = useWordFading(
    !!streaming || paced.revealing,
    fadeMs,
    !longReply && !reducedEffects,
  );
  const [fadeRoot, setFadeRoot] = useState<HTMLDivElement | null>(null);
  // A hidden or occluded window can pause an animation with the word still at
  // opacity zero, and showing a display:none subtree restarts every fade. Mark
  // the spans settled when either happens, so returning does not replay the
  // reply. This runs on those transitions only: calling getAnimations over
  // every word span on a timer stalls the reveal for over a second on a long
  // reply, which is worse than the stall it was meant to heal.
  useEffect(() => {
    if (!fading) return;
    const root = fadeRoot;
    if (!root) return;
    const settleHidden = () => {
      if (document.hidden) settleWordFades(root, true);
    };
    const onBlur = () => settleWordFades(root, true);
    document.addEventListener("visibilitychange", settleHidden);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("visibilitychange", settleHidden);
      window.removeEventListener("blur", onBlur);
    };
  }, [fading, fadeRoot]);
  const fadeStyle = {
    "--word-fade-ms": `${fadeMs}ms`,
    "--word-fade-ease": pacedReveal
      ? "cubic-bezier(0.16, 1, 0.3, 1)"
      : cadence.easing,
  } as CSSProperties;
  // Spans stay while words are fading so a word already on screen keeps its
  // element. Dropping one mid-fade would remount it and fade it again. Once
  // the fade is over they come off, or a finished reply would keep a span per
  // word for as long as this transcript stays mounted.
  const isDocument = !!fileOpen.documentImages;
  const rehypePlugins = useMemo(
    () =>
      markdownRehypePlugins({
        fading,
        remoteMedia,
        isDocument,
        hardBreaks,
      }),
    [fading, remoteMedia, isDocument, hardBreaks],
  );

  return (
    <RemoteMediaContext.Provider value={remoteMedia}>
      <LocalMediaContext.Provider value={!!localMedia}>
        <FileOpenContext.Provider value={fileOpen}>
          <>
            {/* Streamdown takes no style; a contents box passes the fade timing down. */}
            <div ref={setFadeRoot} className="contents" style={fadeStyle}>
              <MarkdownCommit.Provider value={blockCommitted}>
                <Streamdown
                  BlockComponent={DirectionalBlock}
                  className={`agent-markdown min-w-0 font-sans text-sm leading-6 ${fading ? "word-fading" : ""} ${className ?? ""}`}
                  components={MARKDOWN_COMPONENTS}
                  controls={false}
                  dir="auto"
                  isAnimating={!!streaming || paced.revealing}
                  parseIncompleteMarkdown={false}
                  parseMarkdownIntoBlocksFn={parseBlocks}
                  plugins={MARKDOWN_PLUGINS}
                  remarkPlugins={remarkPlugins}
                  rehypePlugins={rehypePlugins}
                >
                  {paced.text}
                </Streamdown>
              </MarkdownCommit.Provider>
            </div>
            <MarkdownFileMenu
              cwd={cwd}
              onOpenFile={onOpenFile}
              fileMenu={fileMenu}
              fileActionError={fileActionError}
              onPick={onFileMenuPick}
              onClose={dismissFileMenu}
              onDismissError={dismissFileError}
            />
          </>
        </FileOpenContext.Provider>
      </LocalMediaContext.Provider>
    </RemoteMediaContext.Provider>
  );
});

export const MarkdownPreview = memo(function MarkdownPreview({
  text,
  streaming,
  cwd,
  onOpenFile,
  header,
  hardBreaks,
  documentPath,
}: {
  text: string;
  streaming?: boolean;
  cwd?: string;
  onOpenFile?: OpenFileFn;
  header?: ReactNode;
  hardBreaks?: boolean;
  /** The Markdown file shown, whose images load from the project, `cwd`. */
  documentPath?: string;
}) {
  const { t } = useLocale();
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();

  return (
    <div
      ref={lockOverscroll}
      tabIndex={0}
      role="region"
      aria-label={t("markdown.preview")}
      className="markdown-preview h-full overflow-y-auto overscroll-none [overflow-anchor:none]"
    >
      <div className="px-6 py-8">
        {header}
        <AgentMarkdown
          text={text}
          streaming={streaming}
          cwd={cwd}
          onOpenFile={onOpenFile}
          hardBreaks={hardBreaks}
          documentPath={documentPath}
        />
      </div>
    </div>
  );
});

export const MarkdownSource = memo(function MarkdownSource({
  text,
}: {
  text: string;
}) {
  const { t } = useLocale();
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();

  return (
    <div
      ref={lockOverscroll}
      tabIndex={0}
      role="region"
      aria-label={t("markdown.source")}
      className="markdown-preview h-full overflow-y-auto overscroll-none [overflow-anchor:none]"
    >
      <pre className="min-h-full min-w-0 whitespace-pre-wrap wrap-break-word px-4 py-3 font-mono text-[13px] leading-5 text-content/85">
        <MarkdownSourceHighlight text={text} />
      </pre>
    </div>
  );
});

export function MarkdownSourceHighlight({ text }: { text: string }) {
  if (!text) return null;
  return (
    <>
      {text.split(/(\n)/).map((part, index) =>
        part === "\n" ? (
          "\n"
        ) : isAtxHeadingLine(part) ? (
          <span key={index} className="markdown-source-heading">
            {part}
          </span>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}
