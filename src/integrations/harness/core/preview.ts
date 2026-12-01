/**
 * Public facade for the tool preview pipeline. The implementation is split by
 * concern so the extractor, the diff builders and the title heuristics can be
 * read and tested independently; importers keep using this module.
 */
export {
  MAX_LINE_CHARS,
  MAX_PREVIEW_LINES,
  isWeakToolTitle,
} from "./previewValues";

export {
  agentInputType,
  agentToolTitle,
  extractSearchQuery,
  extractShellCommand,
  extractSkillName,
  extractToolSkillName,
  formatAgentType,
  isAgentTool,
  isAgentToolName,
  isEditTool,
  isExecuteTool,
  isFileTool,
  isReadTool,
  isSearchTool,
  isSkillTool,
} from "./previewTools";

export {
  codeToolCallFromCode,
  composeToolTitle,
  formatMcpCall,
  mcpToolCallFromCode,
  mcpToolCallsFromCode,
  titleFromToolInput,
} from "./previewTitles";

export {
  contextLines,
  extractToolPreview,
  mergeToolPreview,
  stubFilePreview,
} from "./previewExtract";
