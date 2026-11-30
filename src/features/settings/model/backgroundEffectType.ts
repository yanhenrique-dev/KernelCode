/**
 * The chat-background effect id. It lives at the leaf of the settings model:
 * both `appearance` (which owns the catalog of effects) and the render worker
 * need it, so neither has to import the other's module for a type.
 */
export type NewThreadBackgroundEffect =
  | "none"
  | "dither"
  | "ascii"
  | "halftone"
  | "scanlines"
  | "gradient-blur";
