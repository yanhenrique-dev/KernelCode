import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { getComposerMcpTags, setComposerMcpTags } from "../model/draftCache";
import {
  mcpContext,
  newMcpTag,
  taggedMcpServers,
  type McpTag,
} from "../model/mcpPicker";
import type { McpConnection } from "../../settings/model/mcp";
import {
  getCachedMcpSettings,
  loadMcpSettings,
  subscribeMcpSettings,
  type McpSettingsSnapshot,
} from "../../settings/data/mcpSettingsCache";
import { resizeComposer } from "../model/composerResize";
import type { HarnessId } from "../model/session";

type Options = {
  executionCwd: string;
  harness: HarnessId;
  sessionId?: string;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  /** Applies a tag insertion to the draft and its mirrors. */
  onInsert: (text: string) => void;
};

/**
 * The `/mcp` picker: connections, selected tags and the insertion that keeps
 * the tag token in sync with the textarea.
 */
export function useComposerMcp({
  executionCwd,
  harness,
  sessionId,
  textareaRef,
  onInsert,
}: Options) {
  const [open, setOpen] = useState(false);
  const [connections, setConnections] = useState<McpConnection[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<McpTag[]>(() =>
    sessionId ? getComposerMcpTags(sessionId) : [],
  );
  const insertAt = useRef<number | null>(null);

  const openPicker = useCallback((at: number | null = null) => {
    insertAt.current = at;
    setConnections([]);
    setError("");
    setLoading(true);
    setOpen(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const apply = (snapshot: McpSettingsSnapshot) => {
      setConnections(snapshot.servers);
      setError(snapshot.error);
      setLoading(false);
    };
    const stop = subscribeMcpSettings(executionCwd, apply);
    const cached = getCachedMcpSettings(executionCwd);
    if (cached) apply(cached);
    void loadMcpSettings(executionCwd, false);
    return stop;
  }, [executionCwd, open]);

  useEffect(() => {
    setOpen(false);
    insertAt.current = null;
  }, [executionCwd, harness, sessionId]);

  useEffect(() => {
    if (sessionId) setComposerMcpTags(sessionId, selected);
  }, [sessionId, selected]);

  const close = useCallback(() => {
    insertAt.current = null;
    setOpen(false);
  }, []);

  const pick = useCallback(
    (server: McpConnection) => {
      const el = textareaRef.current;
      if (!el) return;
      const previous = selected.find(
        (item) =>
          item.server.provider === server.provider &&
          item.server.name === server.name &&
          item.server.scope === server.scope &&
          item.server.configPath === server.configPath,
      );
      const tag = previous ?? newMcpTag(server, selected);
      if (!previous) setSelected((current) => [...current, tag]);
      if (!previous || !taggedMcpServers(el.value, [tag]).length) {
        const at = Math.min(insertAt.current ?? el.selectionStart, el.value.length);
        const before = el.value.slice(0, at);
        const after = el.value.slice(at);
        const leading = before && !/\s$/.test(before) ? " " : "";
        const trailing = after && /^\s/.test(after) ? "" : " ";
        const insertion = `${leading}${tag.token}${trailing}`;
        const next = before + insertion + after;
        el.value = next;
        resizeComposer(el);
        el.setSelectionRange(at + insertion.length, at + insertion.length);
        onInsert(next);
      }
      insertAt.current = null;
      setOpen(false);
      el.focus();
    },
    [onInsert, selected, textareaRef],
  );

  const retain = useCallback((text: string) => {
    setSelected((current) => {
      const retained = current.filter(
        (tag) => taggedMcpServers(text, [tag]).length > 0,
      );
      return retained.length === current.length ? current : retained;
    });
  }, []);

  const clear = useCallback(() => setSelected([]), []);

  const context = useCallback(
    (text: string) => mcpContext(taggedMcpServers(text, selected)),
    [selected],
  );

  return {
    open,
    connections,
    loading,
    error,
    selected,
    setSelected,
    openPicker,
    close,
    pick,
    retain,
    clear,
    context,
  };
}
