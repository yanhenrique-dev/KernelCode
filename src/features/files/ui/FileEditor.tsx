import { useEffect, useRef } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { basename } from "../../../platform/tauri/fs";
import { AlertCircle, RotateCcw } from "../../../shared/ui/icons";
import {
  MarkdownViewShell,
  useMarkdownMode,
} from "../../sessions/ui/MarkdownModeToggle";
import { loadFileViewMode, saveFileViewMode } from "../model/fileViewMode";
import { isHtmlPath } from "../model/htmlPreview";
import { useHtmlPreview } from "../../settings/model/displayPrefs";
import { FilePreviewUnavailable } from "./FilePreviewUnavailable";
import { HtmlFilePreview } from "./HtmlFilePreview";
import { MarkdownDocumentPreview } from "../../sessions/ui/MarkdownDocumentPreview";
import { FilePreviewSearch } from "./FilePreviewSearch";
import { CodeMirrorEditor } from "./CodeMirrorEditor";
import { SvgPreview } from "./SvgPreview";
import {
  FILE_EDITOR_AUTOSAVE_DELAY_MS,
  type EditorNavigationRequest,
} from "./fileEditorTypes";
import { useFileEditorDocument } from "./useFileEditorDocument";

export { FILE_EDITOR_AUTOSAVE_DELAY_MS };

type Props = {
  path: string;
  cwd: string;
  active: boolean;
  showDiff?: boolean;
  navigation?: EditorNavigationRequest | null;
  onDirtyChange: (path: string, dirty: boolean) => void;
  onErrorCountChange?: (path: string, count: number) => void;
  onOpenFile?: (path: string) => void;
};

export function FileEditor({
  path,
  cwd,
  active,
  showDiff = false,
  navigation,
  onDirtyChange,
  onErrorCountChange,
  onOpenFile,
}: Props) {
  const { t } = useLocale();
  const {
    loadState,
    saveState,
    draft,
    setDraft,
    gitDiff,
    gitOriginal,
    save,
    stageGit,
    dirtyChange,
    errorCountChange,
    canAutosave,
    relativePath,
    reloadKey,
    retry,
  } = useFileEditorDocument({
    path,
    cwd,
    showDiff,
    onDirtyChange,
    onErrorCountChange,
  });
  const htmlPreviewEnabled = useHtmlPreview();
  const markdown = isMarkdownPath(path);
  const svg = isSvgPath(path);
  // A review tab keeps the git gutter, so it always opens as source.
  const html = !showDiff && htmlPreviewEnabled && isHtmlPath(path);
  // Diff tabs open as source: the git gutter only renders in the editor.
  const [mode, setMode] = useMarkdownMode(
    showDiff ? `review:${path}` : path,
    showDiff ? "source" : html ? "preview" : loadFileViewMode(),
  );
  const sourceNavigationToken = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (
      !navigation ||
      (!markdown && !svg && !html) ||
      sourceNavigationToken.current === navigation.token
    )
      return;
    sourceNavigationToken.current = navigation.token;
    setMode("source");
  }, [markdown, svg, html, navigation, setMode]);

  if (loadState.status === "loading") {
    return (
      <div className="grid h-full place-items-center text-[12px] text-content/45">
        {t("preview.image.opening", { name: basename(path) })}
      </div>
    );
  }

  if (loadState.status === "unsupported") {
    return <FilePreviewUnavailable path={path} cwd={cwd} />;
  }

  if (loadState.status === "error") {
    return (
      <div className="grid h-full place-items-center p-6">
        <div className="max-w-md text-center">
          <AlertCircle className="mx-auto mb-3 size-5 text-red-400" />
          <p className="text-[13px] text-content">
            {t("preview.image.unopenable", { name: basename(path) })}
          </p>
          <p className="mt-1 text-[12px] leading-5 text-content/50">
            {loadState.message}
          </p>
          <button
            type="button"
            onClick={retry}
            className="mx-auto mt-4 flex h-7 items-center gap-1.5 rounded-md bg-content/10 px-2.5 text-[12px] text-content hover:bg-content/15"
          >
            <RotateCcw className="size-3" strokeWidth={1.75} />
            {t("queue.retry")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      {showDiff && gitDiff?.eolOnly && (
        <p
          role="status"
          className="shrink-0 border-b border-stroke px-3 py-1 text-[12px] text-content/60"
        >
          {gitDiff.kind === "staged"
            ? t("files.editor.eol_staged")
            : t("files.editor.eol_unstaged")}
        </p>
      )}
      {markdown || svg || html ? (
        <MarkdownViewShell
          mode={mode}
          viewLabel={html ? t("files.view.html") : undefined}
          onModeChange={(next) => {
            setMode(next);
            // HTML has its own default in Settings, so it must not take over
            // the shared Markdown and SVG view choice.
            if (!showDiff && !html) saveFileViewMode(next);
          }}
          preview={
            markdown ? (
              <FilePreviewSearch
                active={active && mode === "preview"}
                contentVersion={draft}
              >
                <MarkdownDocumentPreview
                  text={draft}
                  metadataLabel={t("files.editor.properties")}
                  cwd={cwd}
                  onOpenFile={onOpenFile}
                  documentPath={path}
                />
              </FilePreviewSearch>
            ) : svg ? (
              <SvgPreview source={draft} label={basename(path)} />
            ) : mode === "preview" ? (
              // Unmounted in source mode: a hidden page would keep running.
              <HtmlFilePreview source={draft} path={path} />
            ) : null
          }
          source={
            <div className="flex h-full min-h-0 min-w-0 flex-col">
              <CodeMirrorEditor
                key={`${path}:${reloadKey}`}
                path={path}
                commentPath={relativePath}
                value={loadState.content}
                showDiff={showDiff}
                gitOriginal={gitOriginal}
                active={active && mode === "source"}
                navigation={navigation}
                onDirtyChange={dirtyChange}
                onErrorCountChange={errorCountChange}
                onSave={save}
                canAutosave={canAutosave}
                onStageGit={
                  showDiff && gitDiff?.kind === "unstaged"
                    ? stageGit
                    : undefined
                }
                onDocChange={setDraft}
              />
            </div>
          }
        />
      ) : (
        <CodeMirrorEditor
          key={`${path}:${reloadKey}`}
          path={path}
          commentPath={relativePath}
          value={loadState.content}
          showDiff={showDiff}
          gitOriginal={gitOriginal}
          active={active}
          navigation={navigation}
          onDirtyChange={dirtyChange}
          onErrorCountChange={errorCountChange}
          onSave={save}
          canAutosave={canAutosave}
          onStageGit={
            showDiff && gitDiff?.kind === "unstaged" ? stageGit : undefined
          }
        />
      )}
      <footer className="flex h-6 shrink-0 items-center border-t border-stroke px-2.5 font-mono text-[10.5px] text-content/40">
        <span className="min-w-0 flex-1 truncate" title={path}>
          {relativePath}
        </span>
        {saveState.status === "saving" ? (
          <span>{t("editor.status.saving")}</span>
        ) : saveState.status === "saved" ? (
          <span>{t("editor.status.saved")}</span>
        ) : saveState.status === "error" ? (
          <span
            className="max-w-64 truncate text-red-400"
            title={saveState.message}
          >
            {t("editor.status.save_failed", { error: saveState.message })}
          </span>
        ) : null}
      </footer>
    </div>
  );
}

function isSvgPath(path: string): boolean {
  return basename(path).toLowerCase().endsWith(".svg");
}

function isMarkdownPath(path: string): boolean {
  const name = basename(path).toLowerCase();
  const extension = name.includes(".") ? name.slice(name.lastIndexOf(".")) : "";
  return [".md", ".mdx", ".markdown"].includes(extension);
}
