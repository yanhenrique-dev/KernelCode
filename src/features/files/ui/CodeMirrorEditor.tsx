import type { EditorNavigationRequest } from "./fileEditorTypes";
import { DiffChunkNav } from "./DiffChunkNav";
import { EditorSelectionMenu } from "./EditorSelectionMenu";
import { DiffCommentComposer } from "../../source-control/ui/DiffCommentComposer";
import { useCodeMirrorView } from "./useCodeMirrorView";

export function CodeMirrorEditor({
  path,
  commentPath,
  value,
  showDiff,
  gitOriginal,
  active,
  navigation,
  onDirtyChange,
  onErrorCountChange,
  onSave,
  canAutosave,
  onStageGit,
  onDocChange,
  formatOnSave = true,
}: {
  path: string;
  commentPath: string;
  value: string;
  showDiff: boolean;
  gitOriginal: string | null;
  active: boolean;
  navigation?: EditorNavigationRequest | null;
  onDirtyChange: (dirty: boolean) => void;
  onErrorCountChange: (count: number) => void;
  onSave: (content: string) => Promise<void>;
  canAutosave: () => boolean;
  onStageGit?: (contents: string) => Promise<void>;
  onDocChange?: (content: string) => void;
  formatOnSave?: boolean;
}) {
  const editor = useCodeMirrorView({
    path,
    value,
    showDiff,
    formatOnSave,
    active,
    navigation,
    commentPath,
    gitOriginal,
    onDirtyChange,
    onErrorCountChange,
    onSave,
    canAutosave,
    onStageGit,
    onDocChange,
  });

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {showDiff ? (
          <DiffChunkNav
            index={editor.chunkNav?.index ?? 0}
            total={editor.chunkNav?.positions.length ?? 0}
            additions={editor.chunkNav?.additions ?? 0}
            deletions={editor.chunkNav?.deletions ?? 0}
            onPrev={() => editor.stepChunkNav(-1)}
            onNext={() => editor.stepChunkNav(1)}
          />
        ) : null}
        <div ref={editor.hostRef} className="min-h-0 flex-1" />
      </div>
      {editor.commentTarget ? (
        <DiffCommentComposer
          path={commentPath}
          target={editor.commentTarget}
          onDismiss={editor.dismissComment}
        />
      ) : null}
      <EditorSelectionMenu
        selection={editor.selectionTarget}
        onDismiss={editor.dismissSelection}
      />
    </>
  );
}
