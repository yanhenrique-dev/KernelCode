import {
  convertFileSrc as nativeConvertFileSrc,
  invoke as nativeInvoke,
  type InvokeArgs,
  type InvokeOptions,
} from "../../node_modules/@tauri-apps/api/core";

export * from "../../node_modules/@tauri-apps/api/core";

const fixtureBackground = new URL(
  "./fixtures/motion-background.png",
  import.meta.url,
).href;

/** Keep fixture paths inside the served benchmark build. */
export function convertFileSrc(filePath: string, protocol?: string): string {
  if (
    filePath === "/fixture/motion-background.png" ||
    filePath === "motion-background.png"
  )
    return fixtureBackground;
  return nativeConvertFileSrc(filePath, protocol);
}

/** Release-only fixture routing; the installed app never includes this module. */
export function invoke<T>(
  command: string,
  args?: InvokeArgs,
  options?: InvokeOptions,
): Promise<T> {
  const fixture = (
    window as unknown as { workspaceInvoke?: typeof nativeInvoke }
  ).workspaceInvoke;
  return (fixture ?? nativeInvoke)<T>(command, args, options);
}
