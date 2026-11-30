//! Usage for the read-only `notes` subcommand.

const NOTES_USAGE: &str = r#"KernelCode notes-only access — read project notes from an agent.

Usage: {exe} notes ACTION [--json JSON | --input FILE|-] [--request-id ID]

Only two actions are allowed:
  notes.list  {"limit":30,"offset":0}  Id, slug, title, short preview, tags,
                  sourceCwd and updatedAt. Current project plus notes with no
                  project. Other projects are excluded. Limit is capped at 100.
  notes.read  {"id":"..."}  Title and body, capped at ~32k characters with a
                  truncation marker. Images and base64 are never returned.

This token is read-only: it cannot write notes or reach sessions, worktrees,
artifacts or orchestration. KernelCode injects KERNELCODE_NOTES_ENDPOINT and
KERNELCODE_NOTES_TOKEN only while its notes-access setting is enabled.

Output is one JSON line: {"ok":true,"result":...} or {"ok":false,"error":"..."}.
"#;

/// Help for `kernelcode notes`, with the executable path quoted for the shell.
pub fn notes_help() -> String {
    super::rendered(NOTES_USAGE)
}
