import { useEffect, useRef, useState } from "react";
import type { UnifiedDiffFileModel } from "../model/unifiedDiffDocument";
import {
  cachedDiffHighlight,
  highlightDiffInBackground,
} from "../model/diffHighlight";

export function useVisibleHighlights(
  files: UnifiedDiffFileModel[],
  visibleKey: string,
) {
  const requests = useRef(
    new Map<
      string,
      {
        blocks: UnifiedDiffFileModel["blocks"];
        controller: AbortController;
      }
    >(),
  );
  const [, repaint] = useState(0);
  useEffect(() => {
    const visible = new Set(visibleKey.split("\n"));
    const currentFiles = new Map(files.map((file) => [file.id, file]));
    for (const [id, job] of requests.current) {
      if (!visible.has(id) || currentFiles.get(id)?.blocks !== job.blocks) {
        job.controller.abort();
        requests.current.delete(id);
      }
    }
    for (const file of files) {
      if (
        !visible.has(file.id) ||
        requests.current.has(file.id) ||
        cachedDiffHighlight(file)
      )
        continue;
      const controller = new AbortController();
      requests.current.set(file.id, {
        blocks: file.blocks,
        controller,
      });
      void highlightDiffInBackground(file, controller.signal)
        .then(() => {
          if (!controller.signal.aborted) repaint((current) => current + 1);
        })
        .catch(() => {});
    }
  }, [files, visibleKey]);
  useEffect(
    () => () => {
      for (const request of requests.current.values())
        request.controller.abort();
      requests.current.clear();
    },
    [],
  );
}
