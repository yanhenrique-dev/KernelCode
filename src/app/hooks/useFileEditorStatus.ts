import { useRef, useState } from "react";

/**
 * Per-file editor status shared by the tab stack and the close/confirm seams.
 *
 * Dirty paths survive a window transfer; lint counts do not, because the
 * editor re-lints on mount. The ref mirrors the set during render so the
 * extracted close hooks can read the latest value without re-registering.
 */
export function useFileEditorStatus(initialDirtyFileIds?: readonly string[]) {
  const [dirtyFiles, setDirtyFiles] = useState<Set<string>>(
    () => new Set(initialDirtyFileIds ?? []),
  );
  const [fileErrorCounts, setFileErrorCounts] = useState<Map<string, number>>(
    () => new Map(),
  );
  const dirtyFilesRef = useRef(dirtyFiles);
  dirtyFilesRef.current = dirtyFiles;

  return {
    dirtyFiles,
    setDirtyFiles,
    dirtyFilesRef,
    fileErrorCounts,
    setFileErrorCounts,
  };
}
