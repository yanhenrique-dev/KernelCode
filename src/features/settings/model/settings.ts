/**
 * The settings model. The pieces live in the modules below; this file stays
 * the single entry point because `settings.flags.test.ts` reads it as a
 * namespace and every exported name is part of the contract.
 */
export * from "./catalog";
export * from "./keybindings";
export * from "./prefs";
