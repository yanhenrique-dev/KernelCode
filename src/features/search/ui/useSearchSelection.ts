import {
  useEffect,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  type AppSearchHit,
  type SearchScope,
} from "../model/appSearch";
import { type SearchOpenFile } from "./searchViewTypes";

type Options = {
  hits: AppSearchHit[];
  trimmed: string;
  scope: SearchScope;
  onClose: () => void;
  onOpenFile: SearchOpenFile;
  onOpenSession: (sessionId: string, blockId?: string, query?: string) => void;
  onOpenProject: (path: string) => void;
};

/** Active result, keyboard navigation and opening the selected hit. */
export function useSearchSelection({
  hits,
  trimmed,
  scope,
  onClose,
  onOpenFile,
  onOpenSession,
  onOpenProject,
}: Options) {
  const [active, setActive] = useState(0);
  const activeHit = hits[active] ?? null;

  useEffect(() => {
    setActive(0);
  }, [trimmed, scope]);

  useEffect(() => {
    if (active >= hits.length) setActive(0);
  }, [active, hits.length]);

  const openHit = (hit: AppSearchHit | null) => {
    if (!hit) return;
    if (hit.kind === "file") {
      onOpenFile(hit.path, undefined, { exact: true });
    } else if (hit.kind === "content") {
      onOpenFile(
        hit.path,
        { line: hit.line, column: hit.column },
        { exact: true },
      );
    } else if (hit.kind === "conversation") {
      onOpenSession(hit.sessionId);
    } else if (hit.kind === "message") {
      onOpenSession(hit.sessionId, hit.blockId, trimmed);
    } else onOpenProject(hit.path);
    onClose();
  };

  const onQueryKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (hits.length === 0) return;
      setActive((index) => (index + 1) % hits.length);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (hits.length === 0) return;
      setActive((index) => (index - 1 + hits.length) % hits.length);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      openHit(activeHit);
    }
  };

  return { active, setActive, activeHit, openHit, onQueryKeyDown };
}
