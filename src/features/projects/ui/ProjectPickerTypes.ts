import type { MonoStatus } from "../../monos/model/mono";

/** A Mono the picker offers beside the projects. */
export type PickerMono = {
  id: string;
  name: string;
  mascot: string;
  color: string;
  status?: MonoStatus;
};

/** Monos listed above the projects; picking one opens it. */
export type PickerMonos = {
  items: readonly PickerMono[];
  /** The Mono open in the main area; then no project is the current one. */
  activeId?: string;
  onOpen: (monoId: string) => void;
  onCreate?: () => void;
};
