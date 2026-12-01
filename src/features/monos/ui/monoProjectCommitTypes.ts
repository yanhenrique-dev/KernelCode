import type { CheckpointFile } from "../../sessions/model/checkpoint";

/** One session file, with its path inside the repository that holds it. */
export type MonoProjectFile = { file: CheckpointFile; relative: string };
