/**
 * Single bridge seam for profile image transfer. Keeping both commands here
 * avoids adding a second direct model-to-bridge importer when the transfer
 * code is split across modules.
 */
export { invoke } from "../../../../platform/tauri/invoke";
export { readBinaryFile } from "../../../../platform/tauri/fs";
