import type { ReactNode } from "react";
import type { ComposerOverlaysProps } from "./ComposerOverlays";
import type { RankedFile } from "../../files/model/fileIndex";
import type { MentionToken } from "../../files/model/fileMentions";
import type { McpConnection } from "../../settings/model/mcp";
import type { Skill, SlashToken } from "../../skills/model/skills";
import type {
  SessionFolder,
  SessionFolderTarget,
} from "../model/sessionFolders";
import type {
  UserQuestionPrompt,
  UserQuestionReply,
} from "../model/userQuestion";

type OverlayState = {
  slash: SlashToken | null;
  mention: MentionToken | null;
  skillActive: number;
  setSkillActive: (index: number) => void;
  creatingSkill: boolean;
  sessionFolderOpen: boolean;
  sessionFolders: SessionFolder[];
  createError: string | null;
  createBusy: boolean;
  skillPickerOpen: boolean;
  pickerOpen: boolean;
  mentionActive: number;
  setMentionActive: (index: number) => void;
};

type McpOverlay = {
  open: boolean;
  connections: McpConnection[];
  loading: boolean;
  error: string;
  pick: (server: McpConnection) => void;
  close: () => void;
};

type Options = {
  shell: boolean;
  compact: boolean;
  beforeComposer: ReactNode;
  question?: UserQuestionPrompt;
  onQuestionReply?: (requestId: number, reply: UserQuestionReply) => void;
  onQuestionInteraction?: (requestId: number) => void;
  mcp: McpOverlay;
  focus: () => void;
  overlay: OverlayState;
  skill: {
    ranked: Skill[];
    onPick: (skill: Skill) => void;
    createSkill: (name: string, scope: "project" | "user") => void;
    startSkillCreation: () => void;
    cancelSkillCreation: () => void;
  };
  mention: {
    open: boolean;
    files: RankedFile[];
    loading: boolean;
    notesEnabled: boolean;
    onPick: (file: RankedFile) => void;
  };
  folder: {
    onPick: (folder: SessionFolderTarget) => void;
    onDismiss: () => void;
  };
  executionCwd: string;
};

/**
 * Binds the composer's pickers to the overlay surface without changing its
 * layout: question, MCP, session folders, skills and mentions keep their order.
 */
export function useComposerOverlayProps({
  shell,
  compact,
  beforeComposer,
  question,
  onQuestionReply,
  onQuestionInteraction,
  mcp,
  focus,
  overlay,
  skill,
  mention,
  folder,
  executionCwd,
}: Options): Omit<ComposerOverlaysProps, "children"> {
  const onMcpDismiss = (reason: "escape" | "outside") => {
    mcp.close();
    if (reason === "escape") focus();
  };

  return {
    shell,
    compact,
    beforeComposer,
    question,
    onQuestionReply,
    onQuestionInteraction,
    mcpPickerOpen: mcp.open,
    mcpConnections: mcp.connections,
    mcpLoading: mcp.loading,
    mcpError: mcp.error,
    onMcpPick: mcp.pick,
    onMcpManage: () => {
      mcp.close();
      window.dispatchEvent(new Event("kernelcode:open-mcp-settings"));
    },
    onMcpDismiss,
    sessionFolderOpen: overlay.sessionFolderOpen,
    sessionFolders: overlay.sessionFolders,
    onSessionFolderPick: folder.onPick,
    onSessionFolderDismiss: () => {
      folder.onDismiss();
      focus();
    },
    skillPickerOpen: overlay.skillPickerOpen,
    rankedSkills: skill.ranked,
    slashQuery: overlay.slash?.query ?? "",
    skillActive: overlay.skillActive,
    creatingSkill: overlay.creatingSkill,
    executionCwd,
    createError: overlay.createError,
    createBusy: overlay.createBusy,
    onSkillActive: overlay.setSkillActive,
    onPickSkill: skill.onPick,
    onSkillStartCreate: skill.startSkillCreation,
    onSkillCancelCreate: skill.cancelSkillCreation,
    onCreateSkill: skill.createSkill,
    mentionOpen: mention.open,
    pickerOpen: overlay.pickerOpen || mcp.open,
    rankedFiles: mention.files,
    mentionQuery: overlay.mention?.query ?? "",
    mentionActive: overlay.mentionActive,
    mentionLoading: mention.loading,
    notesEnabled: mention.notesEnabled,
    onMentionActive: overlay.setMentionActive,
    onPickMention: mention.onPick,
  };
}
