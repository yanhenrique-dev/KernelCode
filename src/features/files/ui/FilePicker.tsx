import { createPortal } from "react-dom";
import { LAYER } from "../../../shared/lib/layers";
import { useLocale } from "../../../shared/lib/locale";
import type { OpenFileFn } from "../../search/model/search";
import { useFilePickerState } from "./FilePickerState";
import { ActionList, FileList } from "./FilePickerList";
import {
  emptyLabel,
  FilePickerEmpty,
  FilePickerSearchField,
} from "./FilePickerSearch";

export { reloadActionHint } from "./FilePickerSearch";

type Props = {
  open: boolean;
  cwd: string;
  openPaths?: string[];
  initialQuery?: string;
  onOpenFile: OpenFileFn;
  onRunAction: (id: string) => void;
  onClose: () => void;
};

export function FilePicker({
  open,
  cwd,
  openPaths = [],
  initialQuery = "",
  onOpenFile,
  onRunAction,
  onClose,
}: Props) {
  const { t } = useLocale();
  const state = useFilePickerState({
    open,
    cwd,
    openPaths,
    initialQuery,
    onOpenFile,
    onRunAction,
    onClose,
  });

  if (!open) return null;

  const empty = emptyLabel(
    {
      cwd,
      query: state.query,
      loading: state.loading,
      error: state.error,
      fileCount: state.files.length,
      matchCount: state.results.length,
      paletteMode: state.paletteMode,
      actionCount: state.actionResults.length,
    },
    t,
  );

  return createPortal(
    <div className="fixed inset-0" style={{ zIndex: LAYER.dialog }}>
      <div className="absolute inset-0" onMouseDown={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={
          state.paletteMode ? t("picker.file.palette") : t("picker.file.goto")
        }
        data-file-picker
        onMouseDown={(e) => e.stopPropagation()}
        className="absolute left-1/2 top-[12%] flex w-[min(560px,calc(100vw-24px))] -translate-x-1/2 flex-col overflow-hidden rounded-lg border border-content/10 bg-content/5 backdrop-blur-xl"
      >
        <FilePickerSearchField
          inputRef={state.search}
          query={state.query}
          paletteMode={state.paletteMode}
          onChange={(value) => {
            state.setQuery(value);
            state.setActive(0);
          }}
          onKeyDown={state.onSearchKey}
        />
        {empty ? (
          <FilePickerEmpty>{empty}</FilePickerEmpty>
        ) : state.paletteMode ? (
          <ActionList
            actions={state.actionResults}
            active={state.active}
            query={state.actionQuery}
            onActive={state.setActive}
            onRun={state.runAction}
          />
        ) : (
          <FileList
            files={state.results}
            active={state.active}
            query={state.query}
            onActive={state.setActive}
            onPick={state.pick}
          />
        )}
      </div>
    </div>,
    document.body,
  );
}
