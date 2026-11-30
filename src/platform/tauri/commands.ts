import { invoke } from "./invoke";

/**
 * Commands migrated to the typed bridge. Adding a command here makes its
 * arguments and result explicit at every call site; unmigrated commands keep
 * using `invoke` from `./invoke` until they can be described the same way.
 */
export type CommandMap = {
  default_cwd: { args: undefined; result: string };
  home_dir: { args: undefined; result: string };
  clipboard_file_paths: { args: undefined; result: string[] };
  read_file_base64: { args: { path: string }; result: string };
  set_active_turns: { args: { sessionIds: string[] }; result: void };
  harness_kill: { args: { sessionId: string }; result: void };
  control_turn_finished: { args: { sessionId: string }; result: void };
  remote_ssh_cancel: { args: { jobId: string }; result: void };
  set_window_glass_enabled: {
    args: {
      enabled: boolean;
      background: { r: number; g: number; b: number };
    };
    result: void;
  };
  set_window_background_blur: {
    args: { enabled: boolean };
    result: boolean;
  };
  set_power_prefs: {
    args: {
      prefs: { preventSleepDuringTurns: boolean };
      expected: { preventSleepDuringTurns: boolean };
    };
    result: void;
  };
  discord_presence_set: {
    args: {
      activity: {
        details: string;
        state?: string;
        startedAt?: number;
      } | null;
    };
    result: void;
  };
  set_performance_prefs: {
    args: {
      prefs: {
        hardwareAcceleration: boolean;
        disableDmabufRenderer: boolean;
        forceVblankTimer: boolean;
      };
      expected: {
        hardwareAcceleration: boolean;
        disableDmabufRenderer: boolean;
        forceVblankTimer: boolean;
      };
    };
    result: void;
  };
};

type InvokeArgs = Record<string, unknown>;

export function invokeCommand<K extends keyof CommandMap>(
  command: K,
  ...args: CommandMap[K]["args"] extends undefined
    ? []
    : [CommandMap[K]["args"]]
): Promise<CommandMap[K]["result"]> {
  return invoke<CommandMap[K]["result"]>(
    command,
    args[0] as InvokeArgs | undefined,
  );
}
