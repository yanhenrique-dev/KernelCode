import type {
  HostDescriptor,
  HostModelCatalog,
  HostSession,
} from "../model/protocol";
import { loadRemoteSnapshot } from "./remoteSessionClient";

const SNAPSHOT_LIMIT = 8;
const snapshots = new Map<string, HostSession>();
const descriptors = new Map<string, HostDescriptor>();
const catalogs = new Map<string, HostModelCatalog>();

const snapshotKey = (machineId: string, sessionId: string) =>
  `${machineId}:${sessionId}`;
const catalogKey = (machineId: string, projectId: string) =>
  JSON.stringify([machineId, projectId]);

export function cachedSessionSnapshot(
  machineId: string,
  sessionId: string,
): HostSession | undefined {
  return snapshots.get(snapshotKey(machineId, sessionId));
}

/** Keeps the most recently opened transcripts so a returning tab paints its
 * conversation before the next host sync arrives. */
export function rememberSessionSnapshot(
  machineId: string,
  sessionId: string,
  snapshot: HostSession,
) {
  const key = snapshotKey(machineId, sessionId);
  snapshots.delete(key);
  snapshots.set(key, snapshot);
  if (snapshots.size > SNAPSHOT_LIMIT) {
    const oldest = snapshots.keys().next().value;
    if (oldest !== undefined) snapshots.delete(oldest);
  }
}

export function forgetSessionSnapshot(
  machineId: string,
  sessionId: string,
) {
  snapshots.delete(snapshotKey(machineId, sessionId));
}

export function cachedDescriptor(
  machineId: string,
): HostDescriptor | undefined {
  return descriptors.get(machineId);
}

export function rememberDescriptor(machineId: string, descriptor: HostDescriptor) {
  descriptors.set(machineId, descriptor);
}

export function cachedModelCatalog(
  machineId: string,
  projectId: string,
): HostModelCatalog | undefined {
  return catalogs.get(catalogKey(machineId, projectId));
}

export function rememberModelCatalog(
  machineId: string,
  projectId: string,
  catalog: HostModelCatalog,
) {
  catalogs.set(catalogKey(machineId, projectId), catalog);
}

/** Fetches a host conversation into the snapshot cache, so its tab opens with
 * the transcript already laid out, as a local session read from disk does. */
export async function preloadRemoteSession(
  machineId: string,
  sessionId: string,
): Promise<void> {
  if (snapshots.has(snapshotKey(machineId, sessionId))) return;
  rememberSessionSnapshot(
    machineId,
    sessionId,
    await loadRemoteSnapshot(machineId, sessionId),
  );
}

/** Test seam: host snapshots outlive a component, never a whole test run. */
export function clearRemoteSessionCache() {
  snapshots.clear();
  descriptors.clear();
  catalogs.clear();
}
