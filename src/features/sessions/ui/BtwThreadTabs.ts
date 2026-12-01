import { useEffect, useMemo, useRef, useState } from "react";

import {
  btwOpenTargetTurnId,
  btwSurfaceHarness,
  sessionBtwThreads,
} from "../model/btw";
import { preferredModelSettings, resolveModel } from "../model/models";
import type {
  Block,
  BtwMessage,
  BtwThread,
  HarnessId,
} from "../model/session";
import { groupTurns } from "../model/transcriptActivity";

export type BtwConversationOptions = {
  /** False when this session cannot take side questions right now. */
  available: boolean;
  blocks: Block[];
  /** The session's current harness; each tab resolves its own from its turn. */
  harness: HarnessId;
  managed?: boolean;
  model?: string;
  modelSettings?: Record<string, string>;
  onSubmit: (
    turn: Block[],
    threadId: string,
    messageId: string,
    text: string,
    model?: string,
    modelSettings?: Record<string, string>,
  ) => boolean | void;
  onRetry: (turn: Block[], threadId: string) => void;
  onDelete?: (turn: Block[], threadId: string) => void;
  onStop?: (turn: Block[], threadId: string) => void;
  onModelChange?: (
    turn: Block[],
    threadId: string,
    model: string,
    modelSettings: Record<string, string>,
  ) => void;
};

export type BtwTab = {
  id: string;
  turn: Block[];
  thread?: BtwThread;
  question?: string;
  status?: BtwThread["status"];
};

function tabHarnessFor(
  blocks: Block[],
  tab: BtwTab,
  sessionHarness: HarnessId,
): HarnessId | undefined {
  const user = tab.turn.find((block) => block.role === "user");
  return (
    tab.thread?.harness ??
    btwSurfaceHarness(blocks, tab.turn, sessionHarness, user?.btwThreads)
  );
}

const NO_MESSAGES: BtwMessage[] = [];
const NO_BLOCKS: Block[] = [];

/**
 * Tabs, drafts and the active thread for `/btw` side conversations, plus the
 * low-level operations that change them. `useBtwConversation` layers the
 * session-facing commands on top.
 */
export function useBtwThreadTabs({
  available,
  blocks,
  harness,
  managed = false,
  model = "",
  modelSettings = {},
  onSubmit,
}: BtwConversationOptions) {
  const [requestedOpen, setRequestedOpen] = useState(false);
  const open = requestedOpen && available;
  // Stay mounted while the close animation plays.
  const [rendered, setRendered] = useState(false);
  if (open && !rendered) setRendered(true);
  const [drafts, setDrafts] = useState<{ id: string; turnId: string }[]>([]);
  const draftTextsRef = useRef<Record<string, string>>({});
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draftModel, setDraftModel] = useState<string | null>(null);
  const [draftModelSettings, setDraftModelSettings] = useState<Record<
    string,
    string
  > | null>(null);
  const [optimistic, setOptimistic] = useState<{
    threadId: string;
    message: BtwMessage;
  } | null>(null);
  // Unsent text the side composer starts from; a new key remounts it.
  const [seed, setSeed] = useState({ key: 0, text: "" });

  const turns = useMemo(() => groupTurns(blocks, managed), [blocks, managed]);
  const entries = useMemo(
    () => sessionBtwThreads(blocks, managed),
    [blocks, managed],
  );
  const tabs = useMemo(() => {
    const next: BtwTab[] = entries.map(({ thread, turn }) => ({
      id: thread.id,
      turn,
      thread,
    }));
    for (const draft of drafts) {
      if (next.some((tab) => tab.id === draft.id)) continue;
      const turn = turns.find((entry) => entry[0]?.id === draft.turnId);
      if (turn) next.push({ id: draft.id, turn });
    }
    return next.map((tab) => {
      const pending = optimistic?.threadId === tab.id ? optimistic : null;
      return {
        ...tab,
        question:
          tab.thread?.messages.find((message) => message.role === "user")
            ?.text ?? pending?.message.text,
        status: tab.thread?.status ?? (pending ? "running" : undefined),
      };
    });
  }, [drafts, entries, optimistic, turns]);
  const active =
    tabs.find((tab) => tab.id === activeId) ?? tabs[tabs.length - 1];
  const activeTabId = active?.id ?? null;
  const persisted = active?.thread;
  const tabHarness = active
    ? tabHarnessFor(blocks, active, harness)
    : undefined;
  const composerHarness = tabHarness ?? harness;
  const baseModelFor = (tab: BtwTab) =>
    tab.turn.find((block) => block.role === "user")?.turnModel?.id ?? model;

  const optimisticForTab =
    optimistic?.threadId === activeTabId ? optimistic.message : undefined;
  const persistedMessages = persisted?.messages ?? NO_MESSAGES;
  // Stable while nothing changes, so the transcript is not re-fed each render.
  const messages = useMemo(
    () =>
      optimisticForTab &&
      !persistedMessages.some((message) => message.id === optimisticForTab.id)
        ? [...persistedMessages, optimisticForTab]
        : persistedMessages,
    [optimisticForTab, persistedMessages],
  );
  const running = persisted?.status === "running" || !!optimisticForTab;
  const selectedModel =
    draftModel ?? persisted?.model ?? (active ? baseModelFor(active) : model);
  const selectedModelSettings = useMemo(() => {
    if (draftModelSettings) return draftModelSettings;
    if (persisted?.modelSettings) return persisted.modelSettings;
    return preferredModelSettings(
      resolveModel(composerHarness, selectedModel),
      modelSettings,
    );
  }, [
    composerHarness,
    draftModelSettings,
    modelSettings,
    persisted?.modelSettings,
    selectedModel,
  ]);

  useEffect(() => {
    if (!available) setRequestedOpen(false);
  }, [available]);

  useEffect(() => {
    if (
      optimistic &&
      entries.some(
        ({ thread }) =>
          thread.id === optimistic.threadId &&
          thread.messages.some(
            (message) => message.id === optimistic.message.id,
          ),
      )
    ) {
      setOptimistic(null);
    }
  }, [optimistic, entries]);

  useEffect(() => {
    const persistedIds = new Set(entries.map(({ thread }) => thread.id));
    setDrafts((current) => {
      const pending = current.filter((draft) => !persistedIds.has(draft.id));
      return pending.length === current.length ? current : pending;
    });
  }, [entries]);

  const finishClose = () => {
    // Availability can disappear without an explicit close (for example when
    // the session changes harness). Do not leave a latent open request that
    // reopens the sheet if availability later returns.
    setRequestedOpen(false);
    setRendered(false);
    setDrafts([]);
    draftTextsRef.current = {};
    setOptimistic(null);
    setDraftModel(null);
    setDraftModelSettings(null);
  };

  const send = (
    tab: BtwTab,
    text: string,
    nextModel: string,
    nextSettings: Record<string, string>,
  ): boolean => {
    const messageId = crypto.randomUUID();
    const accepted = onSubmit(
      tab.turn,
      tab.id,
      messageId,
      text,
      nextModel || undefined,
      nextSettings,
    );
    if (accepted === false) return false;
    setOptimistic({
      threadId: tab.id,
      message: { id: messageId, role: "user", text, createdAt: Date.now() },
    });
    return true;
  };

  // A new tab reads from the latest finished turn at the moment it opens.
  const startDraft = (): BtwTab | null => {
    const turnId = btwOpenTargetTurnId(turns, blocks, harness, managed);
    const turn = turnId
      ? turns.find((entry) => entry[0]?.id === turnId)
      : undefined;
    if (!turnId || !turn) return null;
    const id = crypto.randomUUID();
    setDrafts((current) => [...current, { id, turnId }]);
    setActiveId(id);
    setDraftModel(null);
    setDraftModelSettings(null);
    draftTextsRef.current[id] = "";
    setSeed((current) => ({ key: current.key + 1, text: "" }));
    return { id, turn };
  };

  const selectTab = (id: string) => {
    if (id === activeTabId) return;
    setDraftModel(null);
    setDraftModelSettings(null);
    setActiveId(id);
    setSeed((current) => ({
      key: current.key + 1,
      text: draftTextsRef.current[id] ?? "",
    }));
  };

  return {
    open,
    setRequestedOpen,
    rendered,
    tabs,
    active,
    activeTabId,
    persisted,
    messages,
    pendingBlocks: persisted?.pendingBlocks ?? NO_BLOCKS,
    running,
    harness: composerHarness,
    canAsk: tabHarness != null,
    seed,
    setSeed,
    model: selectedModel,
    modelSettings: selectedModelSettings,
    canStartDraft: btwOpenTargetTurnId(turns, blocks, harness, managed) != null,
    drafts,
    setDrafts,
    draftTextsRef,
    setActiveId,
    setDraftModel,
    setDraftModelSettings,
    setOptimistic,
    finishClose,
    send,
    startDraft,
    selectTab,
    baseModelFor,
    harnessForTab: (tab: BtwTab) => tabHarnessFor(blocks, tab, harness),
  };
}
