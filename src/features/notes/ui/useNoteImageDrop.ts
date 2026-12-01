import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type RefObject,
} from "react";
import { getCurrentWebview } from "../../../platform/tauri/webview";
import {
  insertNoteImagesMarkdown,
  saveNoteImagesFromFiles,
  saveNoteImagesFromPaths,
  type NoteImageAsset,
} from "../data/noteImages";

type Options = {
  noteId: string;
  bodyRef: RefObject<string>;
  sourceFieldRef: RefObject<HTMLTextAreaElement | null>;
  editBody: (body: string) => void;
  scheduleSave: () => void;
  setSaveError: (message: string | null) => void;
};

/**
 * Owns the editor's image drop zone: native Tauri drag events, HTML5 drops,
 * and the busy/overlay state shared by both paths.
 */
export function useNoteImageDrop({
  noteId,
  bodyRef,
  sourceFieldRef,
  editBody,
  scheduleSave,
  setSaveError,
}: Options) {
  const [imageDrag, setImageDrag] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const dropZoneRef = useRef<HTMLDivElement>(null);
  const lastDropAt = useRef(0);

  const insertionRange = useCallback(() => {
    const field = sourceFieldRef.current;
    if (!field) {
      const end = bodyRef.current.length;
      return { start: end, end };
    }
    return {
      start: field.selectionStart,
      end: field.selectionEnd,
    };
  }, [bodyRef, sourceFieldRef]);

  const addDroppedImages = useCallback(
    async (
      load: () => Promise<NoteImageAsset[]>,
      range: { start: number; end: number },
    ) => {
      setImageBusy(true);
      setImageDrag(false);
      try {
        const images = await load();
        const inserted = insertNoteImagesMarkdown(
          bodyRef.current,
          range.start,
          range.end,
          images,
        );
        editBody(inserted.value);
        setSaveError(null);
        scheduleSave();
        window.requestAnimationFrame(() => {
          const field = sourceFieldRef.current;
          if (!field) return;
          field.focus();
          field.setSelectionRange(inserted.cursor, inserted.cursor);
        });
      } catch (err: unknown) {
        setSaveError(err instanceof Error ? err.message : String(err));
      } finally {
        setImageBusy(false);
      }
    },
    [bodyRef, editBody, scheduleSave, setSaveError, sourceFieldRef],
  );

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;

    const toClientPoint = (x: number, y: number) => {
      const scale = window.devicePixelRatio || 1;
      if (scale !== 1 && (x > window.innerWidth || y > window.innerHeight)) {
        return { x: x / scale, y: y / scale };
      }
      return { x, y };
    };
    const overDropZone = (x: number, y: number) => {
      const zone = dropZoneRef.current;
      if (!zone) return false;
      const point = toClientPoint(x, y);
      const rect = zone.getBoundingClientRect();
      return (
        point.x >= rect.left &&
        point.x <= rect.right &&
        point.y >= rect.top &&
        point.y <= rect.bottom
      );
    };

    void getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type === "leave") {
          setImageDrag(false);
          return;
        }
        const { x, y } = event.payload.position;
        const over = overDropZone(x, y);
        if (event.payload.type === "enter" || event.payload.type === "over") {
          setImageDrag(over);
          return;
        }
        if (event.payload.type !== "drop") return;
        setImageDrag(false);
        if (!over || Date.now() - lastDropAt.current < 250) return;
        lastDropAt.current = Date.now();
        const range = insertionRange();
        const paths = event.payload.paths;
        void addDroppedImages(
          () => saveNoteImagesFromPaths(noteId, paths),
          range,
        );
      })
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [addDroppedImages, insertionRange, noteId]);

  const onDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!hasDroppedFiles(event.dataTransfer)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setImageDrag(true);
  };

  const onDragLeave = (event: ReactDragEvent<HTMLDivElement>) => {
    if (
      event.relatedTarget instanceof Node &&
      event.currentTarget.contains(event.relatedTarget)
    )
      return;
    setImageDrag(false);
  };

  const onDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!hasDroppedFiles(event.dataTransfer)) return;
    event.preventDefault();
    setImageDrag(false);
    if (Date.now() - lastDropAt.current < 250) return;
    lastDropAt.current = Date.now();
    const files = [...event.dataTransfer.files];
    if (files.length === 0) return;
    const range = insertionRange();
    void addDroppedImages(() => saveNoteImagesFromFiles(noteId, files), range);
  };

  return {
    imageDrag,
    imageBusy,
    dropZoneRef,
    onDragOver,
    onDragLeave,
    onDrop,
  };
}

function hasDroppedFiles(data: DataTransfer | null): data is DataTransfer {
  if (!data) return false;
  return [...data.types].some(
    (type) => type === "Files" || type === "application/x-moz-file",
  );
}
