import {
  resolveProjectLocation,
  type ProjectLocation,
} from "../../../platform/tauri/fs";
import { pathKey } from "../../../shared/lib/paths";
import { readJson, writeJson } from "../../../shared/lib/storage";
import {
  isLocalProject,
  normalizeProjectPath,
  sameProjectPath,
} from "../model/recents";

const KEY = "kernelcode.projectLocations";

type StoredProjectLocation = {
  path: string;
  identity: string;
};

export type ProjectLocationSync = ProjectLocation & {
  moved: boolean;
};

function read(): Record<string, StoredProjectLocation> {
  const parsed = readJson<unknown>(KEY, {});
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {};
  }
  // Storage is user-editable: a "__proto__" key must be data, not a prototype
  // mutation that silently vanishes on the next write.
  const locations: Record<string, StoredProjectLocation> = Object.create(null);
  for (const [key, value] of Object.entries(parsed)) {
    if (!value || typeof value !== "object") continue;
    const candidate = value as Partial<StoredProjectLocation>;
    if (
      typeof candidate.path !== "string" ||
      !candidate.path ||
      typeof candidate.identity !== "string" ||
      !candidate.identity
    ) {
      continue;
    }
    locations[key] = {
      path: normalizeProjectPath(candidate.path),
      identity: candidate.identity,
    };
  }
  return locations;
}

function write(locations: Record<string, StoredProjectLocation>) {
  writeJson(KEY, locations);
}

function remember(
  locations: Record<string, StoredProjectLocation>,
  location: ProjectLocation,
) {
  const path = normalizeProjectPath(location.path);
  locations[pathKey(path)] = { path, identity: location.identity };
  write(locations);
}

/** Capture an identity without searching for a moved folder. */
export async function rememberProjectLocation(path: string): Promise<void> {
  const normalized = normalizeProjectPath(path);
  if (!isLocalProject(normalized)) return;
  const location = await resolveProjectLocation(normalized);
  if (!location) return;
  remember(read(), location);
}

/** Resolve a missing project among its former siblings and persist the result. */
export async function synchronizeProjectLocation(
  path: string,
): Promise<ProjectLocationSync | null> {
  const normalized = normalizeProjectPath(path);
  if (!isLocalProject(normalized)) {
    return { path: normalized, identity: "", moved: false };
  }
  const oldKey = pathKey(normalized);
  const savedIdentity = read()[oldKey]?.identity;
  const location = await resolveProjectLocation(normalized, savedIdentity);
  if (!location) return null;

  const resolved = normalizeProjectPath(location.path);
  const moved = !sameProjectPath(normalized, resolved);
  // Resolving is async: another project may have saved its identity while we
  // waited. Write on a fresh snapshot so that entry is not clobbered.
  const locations = read();
  if (moved) delete locations[oldKey];
  remember(locations, { ...location, path: resolved });
  return { ...location, path: resolved, moved };
}

export function forgetProjectLocation(path: string): void {
  const locations = read();
  const key = pathKey(normalizeProjectPath(path));
  if (!(key in locations)) return;
  delete locations[key];
  write(locations);
}
