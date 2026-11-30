import { invoke } from "../../../platform/tauri/invoke";
import type { Session } from "../../../features/sessions/model/session";
import { buildPlanPrompt, planTurnPrompt } from "../../../features/sessions/model/plan";
import { prepareAttachments } from "../../../features/sessions/model/attachments";
import { userMessagesAfterHandoff } from "../../../features/sessions/model/handoff";
import {
  orchestrationPlanningPrompt,
  orchestrationRepairPrompt,
} from "../../../features/orchestration/model/orchestrationPlan";
import { shellPath } from "../../../features/orchestration/model/orchestration";
import { preparePrompt } from "../../../features/sessions/model/promptPreparation";
import { loadAgentNotesEnabled } from "../../../features/settings/model/prefs";
import { looksLikeProject } from "../../../features/projects/model/recents";
import { enableNotesAccess } from "../../../features/notes/data/notesAccess";
import {
  habitPostsContext,
  unseenHabitPosts,
} from "../../../features/monos/model/monoHabits";
import { monoForSession, monoLook } from "../../../features/monos/model/mono";
import {
  MONO_PROMPT_VERSION,
  loadMonoFiles,
  monoContext,
  monoTurn,
  planAgentContext,
} from "../../../features/monos/model/monoFiles";
import type { SubmissionPlan } from "./types";
import type { SubmissionTurnInput, TurnRun } from "./turn";

export type PreparedTurnPrompt = {
  attachments: Awaited<ReturnType<typeof prepareAttachments>>;
  prompt: string;
  skillIds: string[];
  turnPrompt: string;
  earlier: string[];
};

/**
 * Prepare the wire prompt before any provider work: attachments, skills,
 * plan/orchestration reshaping and the handoff-only history.
 */
export async function prepareTurnPrompt(
  input: SubmissionTurnInput,
  run: TurnRun,
): Promise<PreparedTurnPrompt> {
  const { candidate, plan, options } = input;
  const preparedAttachments = await prepareAttachments(input.attachments);
  const preparedPrompt =
    candidate.intent === "build" && candidate.approvedPlan
      ? {
          text: buildPlanPrompt(candidate.approvedPlan.text),
          skillIds: [] as string[],
        }
      : await preparePrompt(plan.harnessText, {
          harness: run.current.harness,
          sessionId: input.sessionId,
          cwd: run.workCwd,
        });
  const prompt = preparedPrompt.text;
  const skillIds = preparedPrompt.skillIds;
  const turnPrompt = run.proposalDraft
    ? options?.orchestrationRetry?.response
      ? orchestrationRepairPrompt({
          ...run.proposalDraft,
          error: options.orchestrationRetry.error,
          response: options.orchestrationRetry.response,
        })
      : orchestrationPlanningPrompt(
          prompt,
          run.proposalDraft.settings,
          run.proposalDraft.checkoutCwd ?? run.proposalDraft.cwd,
        )
    : candidate.intent === "plan" && !plan.rawCommand
      ? planTurnPrompt(prompt)
      : prompt;
  const earlier = plan.queuedHandoff
    ? userMessagesAfterHandoff(run.current)
    : [];
  return {
    attachments: preparedAttachments,
    prompt,
    skillIds,
    turnPrompt,
    earlier,
  };
}

/**
 * One short line of system context for opt-in, read-only Notes access. No note
 * body or title ever enters the prompt; the agent fetches what it needs.
 */
export function agentNotesPrompt(): string | null {
  if (!loadAgentNotesEnabled()) return null;
  return "<kernelcode_notes>Notes access is on. Use the KernelCode CLI `notes list` and `notes read <id>` to read notes from this project and notes with no project; notes from other projects are not available. Read-only: no note bodies are included here.</kernelcode_notes>";
}

export type AgentTurnContext = {
  sendText: string;
  agentFiles: Awaited<ReturnType<typeof loadMonoFiles>> | undefined;
  handedFiles: Awaited<ReturnType<typeof loadMonoFiles>> | undefined;
};

/**
 * Add the Mono's identity, memory, habits and app access ahead of the user's
 * message. The returned files are recorded only after the provider accepts
 * the turn.
 */
export async function decorateAgentTurn(context: {
  sessionId: string;
  current: Session;
  plan: SubmissionPlan;
  monoRotation: SubmissionTurnInput["monoRotation"];
  sendText: string;
}): Promise<AgentTurnContext> {
  const { sessionId, current, plan } = context;
  let sendText = context.sendText;
  // The agent's soul and memory live in its folder. A native session is
  // handed them once, and memory again only when it changes.
  const monoRecord = plan.mono ? monoForSession(sessionId) : undefined;
  const agentLook = monoRecord ? monoLook(monoRecord) : undefined;
  const agentFiles = monoRecord
    ? await loadMonoFiles(monoRecord.id).catch(() => undefined)
    : undefined;
  // Who it is counts as part of its soul: a rename or a change to its
  // projects is handed over too, and so is a change to the fixed rules.
  const handedFiles =
    agentFiles &&
    agentLook && {
      ...agentFiles,
      soulHash: `${agentFiles.soulHash}:${agentLook.name}:${agentLook.projects
        .map((project) => project.path)
        .join("|")}:${MONO_PROMPT_VERSION}`,
    };
  const agentPlan = handedFiles
    ? planAgentContext(sessionId, current.providerSessionId, handedFiles)
    : undefined;
  const handAgent = agentPlan ? agentPlan.soul : plan.monoFirstTurn;
  // What the app adds to the user's message rather than them.
  const appContext: string[] = [];
  if (context.monoRotation) {
    appContext.push(context.monoRotation.brief(sessionId));
  }
  // Habit posts land in the chat outside any turn, so the Mono's session has
  // not seen them; the next message carries them once.
  const habitPosts = plan.mono ? unseenHabitPosts(current.blocks) : [];
  if (habitPosts.length) {
    appContext.push(habitPostsContext(habitPosts));
  }
  if (
    agentFiles &&
    agentLook &&
    agentPlan &&
    (agentPlan.soul || agentPlan.memory)
  ) {
    appContext.push(monoContext(agentLook, agentFiles, agentPlan));
  }
  // Opt-in, read-only notes: one short line, never a note body.
  const notesPrompt = agentNotesPrompt();
  if (notesPrompt) appContext.push(notesPrompt);
  // The toggle may have been armed before this session had a project; the
  // grant is attempted here too, where cwd is known and fresh.
  if (notesPrompt && looksLikeProject(current.cwd)) {
    void enableNotesAccess(sessionId, current.cwd).catch(() => undefined);
  }
  if (plan.operatorCommand.matched || handAgent) {
    const cli = `${shellPath(await invoke<string>("app_cli_path"))} app`;
    appContext.push(
      `<kernelcode_app>\n${handAgent ? "App access is always enabled in this thread." : "The user's Operator command enables app access in this thread, including later turns without the command."} You can start sessions, list and create project worktrees, choose a new session's checkout, read, continue, stop, archive or delete other project sessions, save unsent drafts, organize session folders, and read or write saved notes through its local CLI. Run \`${cli} --help\` when you need the exact commands and JSON fields. When reading another session, start with its latest two or three user/assistant exchanges. Request older exchanges with nextBefore or a larger excerpt only if needed. The CLI uses a session credential already in your environment; never print it. New sessions inherit this session's permission mode unless runtimeMode is set explicitly. For a new session with a draft, call sessions.start with its prompt and draft:true; do not submit a seed prompt. Sessions you start appear in the user's sidebar under this session without opening; the user opens them when they want. Only set placement right or down, or reveal:true, when the user asks to see a session open or side by side. The returned ID can be used as besideSessionId to split its pane again or moved into a folder immediately. A normal sessions.start submits its prompt but returns after acceptance, so do not wait for that agent to finish before organizing it.\n</kernelcode_app>`,
    );
  }
  // A Mono reads who it is ahead of the message, so it never takes it for
  // something the user pasted. A command must stay first.
  if (plan.mono && !plan.rawCommand) sendText = monoTurn(sendText, appContext);
  else if (appContext.length)
    sendText += `\n\n${appContext.join("\n\n")}`;
  return { sendText, agentFiles, handedFiles };
}
