import {
  useBtwThreadTabs,
  type BtwConversationOptions,
  type BtwTab,
} from "./BtwThreadTabs";

import { preferredModelSettings, resolveModel } from "../model/models";
import type { HarnessId } from "../model/session";

/**
 * State for `/btw` side conversations. The session's own composer asks the
 * questions while this is open; the sheet shows one tab per side thread.
 */
export function useBtwConversation({
  available,
  blocks,
  harness,
  managed = false,
  model = "",
  modelSettings = {},
  onSubmit,
  onRetry,
  onDelete,
  onStop,
  onModelChange,
}: BtwConversationOptions) {
  const state = useBtwThreadTabs({
    available,
    blocks,
    harness,
    managed,
    model,
    modelSettings,
    onSubmit,
    onRetry,
    onDelete,
    onStop,
    onModelChange,
  });
  const {
    open,
    setRequestedOpen,
    rendered,
    tabs,
    active,
    activeTabId,
    persisted,
    messages,
    pendingBlocks,
    running,
    harness: composerHarness,
    canAsk,
    seed,
    setSeed,
    model: selectedModel,
    modelSettings: selectedModelSettings,
    canStartDraft,
    setDrafts,
    draftTextsRef,
    setActiveId,
    setDraftModel,
    setDraftModelSettings,
    setOptimistic,
    finishClose,
    send,
    startDraft: beginDraft,
    selectTab,
    baseModelFor,
    harnessForTab,
  } = state;

  return {
    open,
    rendered,
    tabs,
    activeTabId,
    persisted,
    messages,
    pendingBlocks,
    running,
    harness: composerHarness,
    canAsk,
    seed,
    model: selectedModel,
    modelSettings: selectedModelSettings,
    canStartDraft,
    finishClose,
    selectTab,
    /**
     * Open a new tab. `text` is sent right away, or left unsent in the side
     * composer with `draft`.
     */
    openWith(text: string, options?: { draft?: boolean }): boolean {
      if (!available) return false;
      const question = text.trim();
      if (!question && !canStartDraft) {
        const existing =
          tabs.find((tab) => tab.id === activeTabId) ?? tabs[tabs.length - 1];
        if (!existing) return false;
        setActiveId(existing.id);
        setSeed((current) => ({
          key: current.key + 1,
          text: draftTextsRef.current[existing.id] ?? "",
        }));
        setRequestedOpen(true);
        return true;
      }
      const previousActiveId = activeTabId;
      const tab = beginDraft();
      if (!tab) return false;
      if (options?.draft) {
        setRequestedOpen(true);
        draftTextsRef.current[tab.id] = text;
        setSeed((current) => ({ key: current.key + 1, text }));
        return true;
      }
      const tabModel = baseModelFor(tab);
      const tabHarness = harnessForTab(tab);
      if (question && tabHarness) {
        const accepted = send(
          tab,
          question,
          tabModel,
          preferredModelSettings(
            resolveModel(tabHarness, tabModel),
            modelSettings,
          ),
        );
        if (!accepted) {
          setDrafts((current) =>
            current.filter((entry) => entry.id !== tab.id),
          );
          delete draftTextsRef.current[tab.id];
          setActiveId(previousActiveId);
          return false;
        }
      }
      setRequestedOpen(true);
      return true;
    },
    startDraft() {
      beginDraft();
    },
    changeDraft(text: string) {
      if (activeTabId) draftTextsRef.current[activeTabId] = text;
    },
    close() {
      setRequestedOpen(false);
    },
    /** False keeps the text in the composer. */
    submit(text: string): boolean {
      const question = text.trim();
      if (!question || running || !active || !canAsk) return false;
      return send(active, question, selectedModel, selectedModelSettings);
    },
    closeTab(tab: BtwTab) {
      const remaining = tabs.filter((entry) => entry.id !== tab.id);
      setDrafts((current) => current.filter((entry) => entry.id !== tab.id));
      if (tab.thread) onDelete?.(tab.turn, tab.id);
      delete draftTextsRef.current[tab.id];
      if (remaining.length === 0) {
        setRequestedOpen(false);
        return;
      }
      if (tab.id === activeTabId) {
        const index = tabs.findIndex((entry) => entry.id === tab.id);
        selectTab(remaining[Math.min(index, remaining.length - 1)].id);
      }
    },
    /** Stop the active tab's streaming answer, keeping what arrived. */
    stop() {
      if (!active) return;
      setOptimistic((current) =>
        current?.threadId === active.id ? null : current,
      );
      if (persisted?.status === "running") onStop?.(active.turn, active.id);
    },
    retry() {
      if (active && persisted) onRetry(active.turn, persisted.id);
    },
    changeModel(nextHarness: HarnessId, nextModel: string) {
      if (nextHarness !== composerHarness) return;
      const nextSettings = preferredModelSettings(
        resolveModel(nextHarness, nextModel),
        selectedModelSettings,
      );
      setDraftModel(nextModel);
      setDraftModelSettings(nextSettings);
      if (persisted && active) {
        onModelChange?.(active.turn, active.id, nextModel, nextSettings);
      }
    },
    changeModelSettings(nextSettings: Record<string, string>) {
      setDraftModelSettings(nextSettings);
      if (persisted && active) {
        onModelChange?.(active.turn, active.id, selectedModel, nextSettings);
      }
    },
  };
}

export type BtwConversation = ReturnType<typeof useBtwConversation>;

export type { BtwConversationOptions, BtwTab };
