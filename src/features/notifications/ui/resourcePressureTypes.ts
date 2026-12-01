/** A process the sampler attributes to one KernelCode session. */
export type OwnedProcess = {
  pid: number;
  identity: string;
  sessionId: string;
  cwd: string;
  command: string;
  cpuPercent: number;
  memoryBytes: number;
  agent: boolean;
};

/** One aggregated application in the consumers list. */
export type ConsumerRow = {
  pid: number;
  name: string;
  processes: number;
  cpuPercent: number;
  memoryBytes: number;
  own: boolean;
};

export type Consumers = { memory: ConsumerRow[]; cpu: ConsumerRow[] };

export type ConsumerTab = "memory" | "cpu";

/** Runs a stop action while the dialog tracks which control is busy. */
export type StopWork = (
  identity: string,
  stop: () => void | Promise<unknown>,
) => Promise<void>;
