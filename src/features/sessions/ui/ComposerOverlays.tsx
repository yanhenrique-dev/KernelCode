import type { ReactNode } from "react";
import { FileMentionPicker } from "./FileMentionPicker";
import { McpServerPicker } from "./McpServerPicker";
import { QuestionForm } from "./QuestionForm";
import { SessionFolderPicker } from "./SessionFolderPicker";
import { SkillPicker } from "../../skills/ui/SkillPicker";
import type { RankedFile } from "../../files/model/fileIndex";
import type {
  SessionFolder,
  SessionFolderTarget,
} from "../model/sessionFolders";
import type { Skill } from "../../skills/model/skills";
import type { McpConnection } from "../../settings/model/mcp";
import type {
  UserQuestionPrompt,
  UserQuestionReply,
} from "../model/userQuestion";

export type ComposerOverlaysProps = {
  shell: boolean;
  compact: boolean;
  /** Content that sat between the question overlay and the composer box. */
  beforeComposer: ReactNode;
  /** The composer box, its context bar, and the runner, kept in the same wrapper. */
  children: ReactNode;
  question?: UserQuestionPrompt;
  onQuestionReply?: (requestId: number, reply: UserQuestionReply) => void;
  onQuestionInteraction?: (requestId: number) => void;
  mcpPickerOpen: boolean;
  mcpConnections: McpConnection[];
  mcpLoading: boolean;
  mcpError: string;
  onMcpPick: (server: McpConnection) => void;
  onMcpManage: () => void;
  onMcpDismiss: (reason: "escape" | "outside") => void;
  sessionFolderOpen: boolean;
  sessionFolders: SessionFolder[];
  onSessionFolderPick: (target: SessionFolderTarget) => void;
  onSessionFolderDismiss: () => void;
  skillPickerOpen: boolean;
  rankedSkills: Skill[];
  slashQuery: string;
  skillActive: number;
  creatingSkill: boolean;
  executionCwd: string;
  createError: string | null;
  createBusy: boolean;
  onSkillActive: (index: number) => void;
  onPickSkill: (skill: Skill) => void;
  onSkillStartCreate: () => void;
  onSkillCancelCreate: () => void;
  onCreateSkill: (name: string, scope: "project" | "user") => void;
  mentionOpen: boolean;
  pickerOpen: boolean;
  rankedFiles: RankedFile[];
  mentionQuery: string;
  mentionActive: number;
  mentionLoading: boolean;
  notesEnabled: boolean;
  onMentionActive: (index: number) => void;
  onPickMention: (file: RankedFile) => void;
};

export function ComposerOverlays({
  shell,
  compact,
  beforeComposer,
  children,
  question,
  onQuestionReply,
  onQuestionInteraction,
  mcpPickerOpen,
  mcpConnections,
  mcpLoading,
  mcpError,
  onMcpPick,
  onMcpManage,
  onMcpDismiss,
  sessionFolderOpen,
  sessionFolders,
  onSessionFolderPick,
  onSessionFolderDismiss,
  skillPickerOpen,
  rankedSkills,
  slashQuery,
  skillActive,
  creatingSkill,
  executionCwd,
  createError,
  createBusy,
  onSkillActive,
  onPickSkill,
  onSkillStartCreate,
  onSkillCancelCreate,
  onCreateSkill,
  mentionOpen,
  pickerOpen,
  rankedFiles,
  mentionQuery,
  mentionActive,
  mentionLoading,
  notesEnabled,
  onMentionActive,
  onPickMention,
}: ComposerOverlaysProps) {
  return (
    <>
      {question && onQuestionReply ? (
        <div
          className={`absolute bottom-full z-30 mb-1 ${
            shell || compact ? "inset-x-0" : "inset-x-1.5"
          }`}
        >
          <QuestionForm
            prompt={question}
            onReply={onQuestionReply}
            onInteraction={onQuestionInteraction}
          />
        </div>
      ) : null}
      {beforeComposer}
      <div className="relative overflow-visible">
        {mcpPickerOpen ? (
          <div className="absolute inset-x-0 bottom-full z-30 mb-1">
            <McpServerPicker
              connections={mcpConnections}
              loading={mcpLoading}
              error={mcpError}
              onPick={onMcpPick}
              onManage={onMcpManage}
              onDismiss={onMcpDismiss}
            />
          </div>
        ) : sessionFolderOpen ? (
          <div className="absolute inset-x-0 bottom-full z-30 mb-1">
            <SessionFolderPicker
              folders={sessionFolders}
              onPick={onSessionFolderPick}
              onDismiss={onSessionFolderDismiss}
            />
          </div>
        ) : skillPickerOpen ? (
          <div className="absolute inset-x-0 bottom-full z-30 mb-1">
            <SkillPicker
              skills={rankedSkills}
              query={slashQuery}
              active={skillActive}
              creating={creatingSkill}
              cwd={executionCwd}
              error={createError}
              busy={createBusy}
              onActive={onSkillActive}
              onPick={onPickSkill}
              onStartCreate={onSkillStartCreate}
              onCancelCreate={onSkillCancelCreate}
              onCreate={onCreateSkill}
            />
          </div>
        ) : null}
        {mentionOpen && !pickerOpen ? (
          <div className="absolute inset-x-0 bottom-full z-30 mb-1">
            <FileMentionPicker
              files={rankedFiles}
              query={mentionQuery}
              active={mentionActive}
              loading={mentionLoading}
              includeNotes={notesEnabled}
              onActive={onMentionActive}
              onPick={onPickMention}
            />
          </div>
        ) : null}
        {children}
      </div>
    </>
  );
}
