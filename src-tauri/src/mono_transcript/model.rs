use serde::Serialize;
use serde_json::Value;

use crate::session_store::SessionRecord;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonoPage {
    pub blocks: Vec<Value>,
    pub before: Option<i64>,
    pub has_newer: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonoTranscript {
    pub(super) before: Option<i64>,
    pub(super) first_block_id: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonoRecord {
    #[serde(flatten)]
    pub(super) session: SessionRecord,
    pub(super) mono_transcript: MonoTranscript,
}
