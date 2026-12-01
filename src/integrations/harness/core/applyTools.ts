import type {
  Session,
  ToolPreview,
} from "../../../features/sessions/model/session";
import type {
  SettledQuestion,
  UserQuestion,
} from "../../../features/sessions/model/userQuestion";
import { mergeToolPreview } from "./preview";
import {
  capToolDetail,
  displayLabel,
  fillPreview,
  finalToolLabel,
  kindTitle,
  normalizeLabel,
  preferLabel,
  samePreview,
} from "./applyHelpers";
import { appendBlock } from "./applyStreams";
import type { HarnessEvent } from "./types";

function attachApproval(
  session: Session,
  event: Extract<HarnessEvent, { type: "approval.requested" }>,
): Session {
  const index = findToolForApproval(session, event);
  if (index >= 0) {
    const blocks = session.blocks.slice();
    const prev = blocks[index];
    const preview = mergeToolPreview(event.preview, prev.tool?.preview);
    const label =
      finalToolLabel(
        session,
        event.kind ?? prev.tool?.kind,
        preferLabel(event.title, prev.tool?.title, prev.text),
        preview,
      ) || prev.text;
    blocks[index] = {
      ...prev,
      text: label || prev.text,
      tool: prev.tool
        ? {
            ...prev.tool,
            kind: event.kind ?? prev.tool.kind,
            title: label || prev.tool.title,
            ...(preview ? { preview } : {}),
          }
        : event.callId
          ? {
              callId: event.callId,
              title: label,
              kind: event.kind,
              ...(preview ? { preview } : {}),
            }
          : prev.tool,
      approval: {
        requestId: event.requestId,
        ...(event.allowAlways === false ? { allowAlways: false } : {}),
      },
    };
    return { ...session, blocks };
  }
  const preview = event.preview;
  const label =
    finalToolLabel(session, event.kind, preferLabel(event.title), preview) ||
    kindTitle(event.kind);
  return appendBlock(session, {
    id: crypto.randomUUID(),
    role: "tool",
    text: label,
    tool: {
      ...(event.callId ? { callId: event.callId } : {}),
      title: label,
      kind: event.kind,
      ...(preview ? { preview } : {}),
    },
    approval: {
      requestId: event.requestId,
      ...(event.allowAlways === false ? { allowAlways: false } : {}),
    },
  });
}

function findToolForApproval(
  session: Session,
  event: Extract<HarnessEvent, { type: "approval.requested" }>,
): number {
  if (event.callId) {
    const byId = session.blocks.findIndex(
      (block) => block.tool?.callId === event.callId,
    );
    if (byId >= 0) return byId;
  }
  const needle = normalizeLabel(event.title);
  const unmatched: number[] = [];
  for (let i = session.blocks.length - 1; i >= 0; i--) {
    const block = session.blocks[i];
    if (block.role !== "tool" || block.approval) continue;
    unmatched.push(i);
    const label = normalizeLabel(block.text || block.tool?.title || "");
    if (needle && label === needle) return i;
  }
  return unmatched.length === 1 ? unmatched[0] : -1;
}

function upsertTool(
  session: Session,
  patch: {
    callId: string;
    title?: string;
    kind?: string;
    status?: string;
    detail?: string;
    preview?: ToolPreview;
    paths?: string[];
    streaming: boolean;
    agentModel?: string;
    agentType?: string;
    background?: boolean;
    /** The questions a live question call is preparing or showing. */
    questions?: UserQuestion[];
    /** The questions a settled question call asked, with what was answered. */
    question?: SettledQuestion;
  },
): Session {
  const index = findToolIndex(session, patch);
  if (index < 0) {
    const detail = capToolDetail(patch.detail);
    const preview = fillPreview(patch.preview, detail, patch.kind, patch.title);
    const label = finalToolLabel(
      session,
      patch.kind,
      displayLabel(patch),
      preview,
    );
    return appendBlock(session, {
      id: crypto.randomUUID(),
      role: "tool",
      text: label,
      streaming: patch.streaming,
      ...(patch.agentModel || patch.agentType
        ? {
            agentRun: {
              name: label,
              ...(patch.agentModel ? { model: patch.agentModel } : {}),
              ...(patch.agentType ? { agentType: patch.agentType } : {}),
              steps: [],
            },
          }
        : {}),
      tool: {
        callId: patch.callId,
        title: label,
        kind: patch.kind,
        status: patch.status,
        ...(detail ? { detail } : {}),
        ...(preview ? { preview } : {}),
        ...(patch.paths ? { paths: patch.paths } : {}),
        ...(patch.background ? { background: true } : {}),
        ...(patch.questions ? { questions: patch.questions } : {}),
        ...(patch.question ? { question: patch.question } : {}),
      },
    });
  }
  const prev = session.blocks[index];
  const detail = capToolDetail(patch.detail) ?? prev.tool?.detail;
  const preview = fillPreview(
    mergeToolPreview(patch.preview, prev.tool?.preview),
    detail,
    patch.kind ?? prev.tool?.kind,
    patch.title,
  );
  const label = finalToolLabel(
    session,
    patch.kind ?? prev.tool?.kind,
    displayLabel(patch, prev),
    preview,
  );
  const kind = patch.kind ?? prev.tool?.kind;
  const status = patch.status ?? prev.tool?.status;
  const paths = patch.paths ?? prev.tool?.paths;
  const agentName = prev.agentRun?.steps.length ? prev.agentRun.name : label;
  if (
    prev.text === label &&
    prev.streaming === patch.streaming &&
    prev.tool?.title === label &&
    prev.tool?.kind === kind &&
    prev.tool?.status === status &&
    prev.tool?.detail === detail &&
    prev.tool?.paths === paths &&
    prev.tool?.questions === (patch.questions ?? prev.tool?.questions) &&
    prev.tool?.question === (patch.question ?? prev.tool?.question) &&
    (!patch.agentModel || prev.agentRun?.model === patch.agentModel) &&
    (!patch.agentType || prev.agentRun?.agentType === patch.agentType) &&
    (!prev.agentRun || prev.agentRun.name === agentName) &&
    samePreview(prev.tool?.preview, preview)
  ) {
    return session;
  }
  const blocks = session.blocks.slice();
  blocks[index] = {
    ...prev,
    text: label,
    streaming: patch.streaming,
    ...(patch.agentModel || patch.agentType || prev.agentRun
      ? {
          agentRun: {
            steps: prev.agentRun?.steps ?? [],
            ...prev.agentRun,
            name: agentName,
            ...(patch.agentModel ? { model: patch.agentModel } : {}),
            ...(patch.agentType || prev.agentRun?.agentType
              ? { agentType: patch.agentType ?? prev.agentRun?.agentType }
              : {}),
          },
        }
      : {}),
    tool: {
      callId: patch.callId,
      title: label,
      kind,
      status,
      ...(detail ? { detail } : {}),
      ...(!detail && prev.tool?.detailOmitted ? { detailOmitted: true } : {}),
      ...(preview ? { preview } : {}),
      ...(paths ? { paths } : {}),
      ...(prev.tool?.background ? { background: true } : {}),
      ...(patch.questions ?? prev.tool?.questions
        ? { questions: patch.questions ?? prev.tool?.questions }
        : {}),
      ...(patch.question ?? prev.tool?.question
        ? { question: patch.question ?? prev.tool?.question }
        : {}),
    },
  };
  return { ...session, blocks };
}

function findToolIndex(
  session: Session,
  patch: { callId: string; title?: string },
): number {
  if (patch.callId) {
    const byId = session.blocks.findIndex(
      (block) => block.tool?.callId === patch.callId,
    );
    if (byId >= 0) return byId;
  }
  const needle = normalizeLabel(patch.title || "");
  if (!needle) return -1;
  return session.blocks.findIndex((block) => {
    if (block.role !== "tool" || !block.approval || block.tool?.callId) {
      return false;
    }
    return normalizeLabel(block.text || block.tool?.title || "") === needle;
  });
}

export { attachApproval, upsertTool };
