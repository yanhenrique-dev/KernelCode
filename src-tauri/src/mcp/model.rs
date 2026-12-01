//! Wire shape of a discovered MCP server.
//!
//! The derives and `camelCase` renames are the frontend contract; the field
//! names must keep matching what the settings UI reads.

use serde::Serialize;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpConnection {
    pub(super) provider: String,
    pub(super) name: String,
    pub(super) scope: String,
    pub(super) config_path: String,
    pub(super) transport: String,
    pub(super) enabled: bool,
}
