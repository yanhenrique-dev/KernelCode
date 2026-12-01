import { invoke } from "../../../platform/tauri/invoke";
import type { Consumers, OwnedProcess } from "./resourcePressureTypes";

/** The sampler's reply; stall share is computed by the polling hook. */
export type ResourceUsage = {
  cpuPercent: number | null;
  memoryPressure: number | null;
  memoryTotal?: number | null;
  memoryAvailable?: number | null;
};

/**
 * One door to the resource commands. Keeping the bridge here leaves the
 * notice's hooks and views free of platform imports.
 */
export function sampleResourceUsage(): Promise<ResourceUsage> {
  return invoke("resource_usage");
}

export function loadOwnedProcesses(): Promise<OwnedProcess[]> {
  return invoke("resource_processes");
}

export function loadResourceConsumers(): Promise<Consumers> {
  return invoke("resource_consumers");
}

export function stopResourceTool(
  pid: number,
  identity: string,
): Promise<unknown> {
  return invoke("resource_stop_tool", { pid, identity });
}
