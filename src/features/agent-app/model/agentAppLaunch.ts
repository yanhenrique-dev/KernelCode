import { isHarnessAvailable } from "../../../integrations/harness/core/availability";
import {
  mergeModelSettings,
  modelEffortSetting,
  modelsFor,
  preferredModelId,
  resolveModel,
} from "../../sessions/model/models";
import {
  HARNESSES,
  RUNTIME_MODES,
  type HarnessId,
  type Session,
} from "../../sessions/model/session";
import { pathKey } from "../../../shared/lib/paths";
import type { SplitDir } from "../../workspace/model/layout";
import type { SessionLaunch } from "../../sessions/model/sessionLaunch";
import type { AgentAppHost } from "./agentAppTypes";
import {
  agentPrompt,
  completionRecipient,
  optionalString,
  requiredString,
} from "./agentAppFields";
import { fileInMonoFolder, requireProject } from "./agentAppProjects";

function startLaunch(
  source: Session,
  input: Record<string, unknown>,
  host: AgentAppHost,
): SessionLaunch {
  const cwd = requireProject(source, input, host);
  const prompt = agentPrompt(input.prompt);
  const draft = input.draft ?? false;
  if (typeof draft !== "boolean") throw new Error("draft must be a boolean");
  const harness = input.harness ?? source.harness;
  if (!HARNESSES.includes(harness as HarnessId))
    throw new Error("Unknown harness; run models.list for available providers");
  const chosenHarness = harness as HarnessId;
  if (!isHarnessAvailable(chosenHarness))
    throw new Error(`${chosenHarness} is not available in KernelCode`);
  const requestedModel = optionalString(input.model, "model");
  const model = requestedModel
    ? modelsFor(chosenHarness).find((entry) => entry.id === requestedModel)
    : resolveModel(
        chosenHarness,
        chosenHarness === source.harness
          ? source.model
          : preferredModelId(chosenHarness),
      );
  if (!model || model.harness !== chosenHarness)
    throw new Error("Unknown model; run models.list for exact model IDs");
  const rawSettings = input.modelSettings;
  if (
    rawSettings !== undefined &&
    (!rawSettings ||
      typeof rawSettings !== "object" ||
      Array.isArray(rawSettings))
  )
    throw new Error(
      "modelSettings must be an object of setting IDs and values",
    );
  const requestedSettings = {
    ...((rawSettings ?? {}) as Record<string, unknown>),
  };
  if (input.effort !== undefined) {
    const effort = modelEffortSetting(model);
    if (!effort)
      throw new Error(`${model.id} does not expose an effort setting`);
    requestedSettings[effort.id] = requiredString(input.effort, "effort", 128);
  }
  for (const [key, value] of Object.entries(requestedSettings)) {
    const setting = model.settings?.find((entry) => entry.id === key);
    if (
      !setting ||
      typeof value !== "string" ||
      !setting.options.some((option) => option.value === value)
    )
      throw new Error(
        `Invalid model setting ${key}; run models.list for allowed values`,
      );
  }
  const runtimeMode = input.runtimeMode ?? source.runtimeMode;
  if (!RUNTIME_MODES.includes(runtimeMode as Session["runtimeMode"]))
    throw new Error(`runtimeMode must be one of: ${RUNTIME_MODES.join(", ")}`);
  const reveal = input.reveal ?? false;
  if (typeof reveal !== "boolean") throw new Error("reveal must be a boolean");
  const workspaceMode = input.workspaceMode ?? "current";
  if (workspaceMode !== "current" && workspaceMode !== "worktree")
    throw new Error("workspaceMode must be current or worktree");
  const worktreeBase = optionalString(input.worktreeBase, "worktreeBase");
  if (worktreeBase && workspaceMode !== "worktree")
    throw new Error("worktreeBase requires workspaceMode worktree");
  const worktreeCwd = optionalString(input.worktreeCwd, "worktreeCwd");
  if (worktreeCwd && workspaceMode !== "current")
    throw new Error("worktreeCwd requires workspaceMode current");
  const startingMono = host.monoOf?.(source.id);
  const currentWorktree =
    worktreeCwd ||
    (pathKey(cwd) === pathKey(source.cwd) ? source.worktreeCwd : undefined);
  return {
    cwd,
    prompt,
    // Only a Mono's own preference hides what it starts. A regular session
    // with /operator has no Mono, and its launches belong in the sidebar.
    ...(startingMono && startingMono.showStartedSessionsInSidebar !== true
      ? { sidebarHidden: true }
      : {}),
    ...(draft ? { draft: true } : {}),
    harness: chosenHarness,
    model: model.id,
    modelSettings: mergeModelSettings(model, {
      ...(chosenHarness === source.harness && model.id === source.model
        ? source.modelSettings
        : {}),
      ...(requestedSettings as Record<string, string>),
    }),
    runtimeMode: runtimeMode as Session["runtimeMode"],
    // A Mono delegates work without navigating the user out of their chat.
    reveal: host.isMono(source.id) ? false : reveal,
    workspaceMode,
    ...(workspaceMode === "current" && currentWorktree
      ? { worktreeCwd: currentWorktree }
      : {}),
    ...(worktreeBase ? { worktreeBase } : {}),
  };
}

export async function handleSessionStart(
  source: Session,
  requestId: string,
  input: Record<string, unknown>,
  host: AgentAppHost,
): Promise<unknown> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(requestId))
    throw new Error(
      "request ID must use letters, digits, underscores or hyphens",
    );
  const launch = startLaunch(source, input, host);
  const notifyMonoId = completionRecipient(source, input, host, true);
  const requestedWorktreeCwd = optionalString(
    input.worktreeCwd,
    "worktreeCwd",
  );
  if (requestedWorktreeCwd !== undefined) {
    const chosen = (await host.worktrees(launch.cwd)).worktrees.find(
      (tree) =>
        !tree.missing &&
        pathKey(tree.path) === pathKey(requestedWorktreeCwd),
    );
    if (!chosen)
      throw new Error(
        "Worktree is unavailable in this project; run worktrees.list",
      );
    launch.worktreeCwd =
      pathKey(chosen.path) === pathKey(launch.cwd)
        ? undefined
        : chosen.path;
  }
  const placement = input.placement ?? "tab";
  if (placement !== "tab" && placement !== "right" && placement !== "down")
    throw new Error("placement must be tab, right or down");
  if (input.besideSessionId !== undefined && placement === "tab")
    throw new Error("besideSessionId requires placement right or down");
  const besideSessionId =
    placement === "tab"
      ? undefined
      : (optionalString(input.besideSessionId, "besideSessionId", 256) ??
        source.id);
  const id = `app-${source.id}-${requestId}`;
  if (besideSessionId)
    await host.start(
      launch,
      id,
      { direction: placement as SplitDir, besideSessionId },
      ...(notifyMonoId ? [notifyMonoId] : []),
    );
  else if (notifyMonoId) await host.start(launch, id, undefined, notifyMonoId);
  else await host.start(launch, id);
  const folder = host.monoOf?.(source.id)?.folder;
  if (folder && !launch.sidebarHidden)
    fileInMonoFolder(launch.cwd, id, folder);
  return {
    id,
    cwd: launch.cwd,
    harness: launch.harness,
    model: launch.model,
    submitted: !launch.draft,
    draft: !!launch.draft,
    ...(notifyMonoId ? { notifyOnComplete: true } : {}),
  };
}
