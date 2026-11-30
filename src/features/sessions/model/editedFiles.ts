import { isEditTool } from "../../../integrations/harness/core/preview";
import { displayPath } from "../../../shared/lib/paths";
import type { Block } from "./session";

/**
 * A transcript block that actually edited a file. The provider's edit-tool
 * classification and the label it carries belong to one seam: the handoff and
 * second-opinion paths used to repeat both checks with slightly different
 * role guards.
 */
export function isEditedFileBlock(block: Block): boolean {
  if (block.role !== "tool" && block.role !== "approval") return false;
  return isEditTool(
    block.tool?.kind,
    block.text || block.tool?.title,
    block.tool?.preview,
  );
}

/** Path an edit block points at, relative to the session cwd when possible. */
export function editedFilePath(block: Block, cwd?: string): string | undefined {
  const preview = block.tool?.preview;
  return preview?.path ? displayPath(preview.path, cwd) : preview?.fileName;
}
