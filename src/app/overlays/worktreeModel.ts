/**
 * Single app-layer entry point for the worktree model.
 *
 * The model's bridge fan-out is at its budget; routing the overlay hooks and
 * the workspace through one re-export keeps the importer count flat while the
 * dialog seams move out of `App.tsx`.
 */
export * from "../../features/source-control/model/worktrees";
