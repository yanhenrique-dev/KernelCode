import { useEffect, useSyncExternalStore } from "react";
import { invoke } from "../../../platform/tauri/invoke";

/** The signed-in OpenCode identity, read from OpenCode's own local account. */
export type OpenCodeAccount = {
  email: string;
  label?: string;
  organization?: string;
};

let snapshot: OpenCodeAccount | null = null;
let loaded = false;
let inflight: Promise<OpenCodeAccount | null> | null = null;
const listeners = new Set<() => void>();

function publish(account: OpenCodeAccount | null) {
  snapshot = account;
  loaded = true;
  for (const listener of listeners) listener();
}

/** Copy only the validated fields: the payload crosses the host boundary. */
function readAccount(value: unknown): OpenCodeAccount | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const email = raw.email;
  if (typeof email !== "string" || email.trim() === "") return null;
  const account: OpenCodeAccount = { email };
  if (typeof raw.label === "string" && raw.label.trim() !== "") {
    account.label = raw.label;
  }
  if (typeof raw.organization === "string" && raw.organization.trim() !== "") {
    account.organization = raw.organization;
  }
  return account;
}

/** Reads once per session. */
function loadOpenCodeAccount(): Promise<OpenCodeAccount | null> {
  if (loaded) return Promise.resolve(snapshot);
  if (inflight) return inflight;
  inflight = invoke<unknown>("opencode_account")
    .then((value) => {
      const account = readAccount(value);
      publish(account);
      return account;
    })
    .catch(() => {
      publish(null);
      return null;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

function subscribeOpenCodeAccount(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
  };
}

function getOpenCodeAccountSnapshot(): OpenCodeAccount | null {
  return snapshot;
}

export function useOpenCodeAccount(): OpenCodeAccount | null {
  const account = useSyncExternalStore(
    subscribeOpenCodeAccount,
    getOpenCodeAccountSnapshot,
    getOpenCodeAccountSnapshot,
  );
  useEffect(() => {
    void loadOpenCodeAccount();
  }, []);
  return account;
}
