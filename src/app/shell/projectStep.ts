/** The project a `Project: Previous` / `Project: Next` step is heading to. */
export type ProjectStep = { to: string; direction: 1 | -1 };

/** The one-slot handshake between a step request and the sidebar that applies it. */
export type ProjectStepBuffer = {
  note: (to: string, delta: number) => void;
  take: () => ProjectStep | null;
};

/**
 * Creates an isolated step handshake. The direction survives a wrap past the
 * last project to the first (or back); ownership is explicit so callers can
 * inject one instead of sharing a module-level slot.
 */
export function createProjectStepBuffer(): ProjectStepBuffer {
  let pending: ProjectStep | null = null;
  return {
    note(to, delta) {
      pending = { to, direction: delta < 0 ? -1 : 1 };
    },
    take() {
      const step = pending;
      pending = null;
      return step;
    },
  };
}

const defaultBuffer = createProjectStepBuffer();

/** The app-wide handshake used by the title bar and the sidebar. */
export const noteProjectStep = defaultBuffer.note;
export const takeProjectStep = defaultBuffer.take;
