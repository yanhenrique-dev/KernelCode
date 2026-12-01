import {
  useEffect,
  useRef,
  useState,
  useContext,
  type ComponentProps,
} from "react";
import { CodeBlock, useIsCodeFenceIncomplete } from "streamdown";
import { FileTypeIcon } from "../../files/ui/FileTypeIcon";
import { useColorScheme } from "../../settings/ui/useColorScheme";
import { useLocale } from "../../../shared/lib/locale";
import { resolveWorkspaceFileReference } from "../../../shared/lib/paths";
import {
  highlightLanguageFor,
  isPlaintextFence,
} from "../model/plaintextFence";
import { HighlightedCodeBlock } from "./HighlightedCodeBlock";
import { FileOpenContext } from "./AgentMarkdownContext";
import { copyText } from "./AgentMarkdownPlatform";
import {
  codeMeta,
  fileNameForLanguage,
  inlineFileName,
  parseCodeFence,
} from "./AgentMarkdownCodeFence";
import { textContent } from "./AgentMarkdownText";
import { MERMAID_BASE_CONFIG, mermaid } from "./AgentMarkdownPlugins";

type MarkdownCodeProps = ComponentProps<"code"> & { node?: unknown };

export function MarkdownCode({
  children,
  className,
  node,
  onContextMenu,
  ...props
}: MarkdownCodeProps) {
  const incomplete = useIsCodeFenceIncomplete();
  const { cwd, onOpenFile, onFileContextMenu } = useContext(FileOpenContext);
  const block = Object.prototype.hasOwnProperty.call(props, "data-block");
  if (!block) {
    const text = textContent(children);
    const fileName = inlineFileName(text);
    const file = fileName
      ? resolveWorkspaceFileReference(text, cwd)
      : undefined;
    const open =
      file && onOpenFile
        ? () => onOpenFile(file.path, file.navigation)
        : undefined;
    return (
      <code
        {...props}
        dir="ltr"
        className={`inline-flex items-center gap-1 rounded-md bg-content/8 px-1.5 min-h-6 max-w-full [overflow-wrap:anywhere] align-baseline font-mono text-[0.8em] text-content ${
          open ? "cursor-pointer hover:text-sky-300 hover:underline" : ""
        } ${className ?? ""}`}
        role={open ? "link" : undefined}
        tabIndex={open ? 0 : undefined}
        onClick={open}
        onContextMenu={(event) => {
          onContextMenu?.(event);
          if (event.defaultPrevented || !file || !onFileContextMenu) return;
          onFileContextMenu(event, file.path, file.navigation);
        }}
        onKeyDown={
          open
            ? (event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  open();
                }
              }
            : undefined
        }
      >
        {fileName ? (
          <span aria-hidden="true">
            <FileTypeIcon name={fileName} isDir={false} size={14} />
          </span>
        ) : null}
        {children}
      </code>
    );
  }

  const meta = codeMeta(node);
  const fence = parseCodeFence(className, meta);
  if (fence.language.toLowerCase() === "mermaid") {
    return (
      <MermaidBlock code={textContent(children)} incomplete={incomplete} />
    );
  }
  const iconName =
    fence.fileName ??
    (fence.language ? fileNameForLanguage(fence.language) : "");
  const lineNumbers = !/\bnoLineNumbers\b/.test(meta);
  const code = textContent(children);
  // highlightLanguageFor swaps the fence language for "js" so Shiki still
  // colors plaintext fences, but Streamdown's CodeBlock reuses that same
  // value for the header label. Without this, a `text` fence would show a
  // "js" header, and an untagged fence would gain a header it never had.
  // Render our own label with the original language instead, and hide
  // Streamdown's via CSS (see .markdown-code-fallback-label in index.css).
  const isPlaintextFallback = isPlaintextFence(fence.language);

  return (
    <div className="markdown-code-shell" dir="ltr">
      {iconName ? (
        <span className="markdown-code-icon" aria-hidden="true">
          <FileTypeIcon name={iconName} isDir={false} />
        </span>
      ) : null}
      {fence.filePath ? (
        <MarkdownCodePath path={fence.filePath} startLine={fence.startLine} />
      ) : isPlaintextFallback ? (
        <span className="markdown-code-fallback-label">{fence.language}</span>
      ) : null}
      <CodeCopyButton code={code} />
      <HighlightedCodeBlock
        code={code}
        isIncomplete={incomplete}
        language={highlightLanguageFor(fence.language, code)}
        lineNumbers={lineNumbers}
        startLine={fence.startLine}
      />
    </div>
  );
}

function CodeCopyButton({ code }: { code: string }) {
  const { t } = useLocale();
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    setCopied(false);
    return () => {
      if (timer.current != null) window.clearTimeout(timer.current);
    };
  }, [code]);

  return (
    <button
      type="button"
      title={copied ? t("transcript.copied") : t("markdown.copy_code")}
      aria-label={copied ? t("transcript.copied") : t("markdown.copy_code")}
      className={`markdown-code-copy ${copied ? "is-copied" : ""}`}
      onClick={() => {
        void copyText(code.replace(/\r?\n$/, "")).then(
          () => {
            setCopied(true);
            if (timer.current != null) window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => setCopied(false), 1500);
          },
          () => {},
        );
      }}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <g className="markdown-code-copy-pages">
          <path d="M12 4H6a2 2 0 0 0-2 2v6" />
          <rect x="7" y="7" width="9" height="9" rx="1.5" />
        </g>
        <path
          className="markdown-code-copy-check"
          d="M4.5 10.5 8.2 14 15.5 6.5"
        />
      </svg>
    </button>
  );
}

function MermaidBlock({
  code,
  incomplete,
}: {
  code: string;
  incomplete: boolean;
}) {
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const colorScheme = useColorScheme();

  useEffect(() => {
    if (incomplete) {
      setSvg(null);
      setFailed(false);
      return;
    }
    let cancelled = false;
    setSvg(null);
    setFailed(false);
    const id = `mermaid-${Math.abs(hashCode(code)).toString(36)}-${Date.now().toString(36)}`;
    void mermaid
      .getMermaid({
        ...MERMAID_BASE_CONFIG,
        theme: colorScheme === "light" ? "default" : "dark",
      })
      .render(id, code)
      .then((result) => {
        if (cancelled) return;
        setSvg(result.svg);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [code, incomplete, colorScheme]);

  if (incomplete || failed) {
    return (
      <div className="markdown-code-shell" dir="ltr">
        <span className="markdown-code-icon" aria-hidden="true">
          <FileTypeIcon name="diagram.mmd" isDir={false} />
        </span>
        <CodeCopyButton code={code} />
        <CodeBlock
          code={code}
          isIncomplete={incomplete}
          language="mermaid"
          lineNumbers={false}
        />
      </div>
    );
  }

  if (!svg) {
    return (
      <div className="h-32 animate-pulse rounded-[10px] border border-content/10 bg-content/6" />
    );
  }

  return (
    <div
      className="mermaid-block overflow-x-auto rounded-[10px] border border-content/10 bg-content/6 p-3"
      data-streamdown="mermaid-block"
      dir="ltr"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

function hashCode(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash << 5) - hash + value.charCodeAt(i);
    hash |= 0;
  }
  return hash;
}

function MarkdownCodePath({
  path,
  startLine,
}: {
  path: string;
  startLine?: number;
}) {
  const { cwd, onOpenFile, onFileContextMenu } = useContext(FileOpenContext);
  const file = resolveWorkspaceFileReference(path, cwd);
  if (!file || !onOpenFile) {
    return <span className="markdown-code-path">{path}</span>;
  }
  const navigation =
    file.navigation ??
    (startLine && startLine > 0 ? { line: startLine } : undefined);
  return (
    <button
      type="button"
      className="markdown-code-path markdown-code-path-link"
      title={file.path}
      onClick={() => onOpenFile(file.path, navigation)}
      onContextMenu={(event) =>
        onFileContextMenu?.(event, file.path, navigation)
      }
    >
      {path}
    </button>
  );
}
