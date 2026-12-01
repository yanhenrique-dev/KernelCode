/** The provider's answer for a restored session binding. */
export type HarnessSessionReconcile = {
  state: "alive" | "missing" | "offline";
  active: boolean;
};
