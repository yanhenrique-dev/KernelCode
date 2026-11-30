import { homedir } from "node:os";
import { join } from "node:path";

export function defaultDataDir(home: string = homedir()): string {
  return join(home, ".kernelcode-host");
}
