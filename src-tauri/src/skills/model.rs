//! Wire type returned by the skills commands.
//!
//! The derives and `camelCase` names are the frontend contract; field names
//! must keep matching what the skill picker expects.

use serde::Serialize;

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredSkill {
    /// Path-derived skill id: the source directory containing `SKILL.md`, or
    /// the file stem for flat `<skill-id>.md` skills. Used for `/id` tokens.
    pub id: String,
    pub name: String,
    pub description: String,
    pub path: String,
    pub scope: String,
    pub source: String,
}
