use serde::Serialize;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HarnessLine {
    pub(crate) session_id: String,
    pub(crate) line: String,
}

/// Stdout lines in arrival order; one event carries every line from a window.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HarnessLines {
    pub(crate) session_id: String,
    pub(crate) lines: Vec<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HarnessExit {
    pub(crate) session_id: String,
    pub(crate) code: Option<i32>,
    pub(crate) pid: u32,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HarnessSseBatch {
    pub(crate) session_id: String,
    pub(crate) events: Vec<String>,
}
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HarnessSseEnd {
    pub(crate) session_id: String,
    pub(crate) error: Option<String>,
    /// Frames the stream could not hand to the renderer: an oversized frame or
    /// frames the bounded intake refused. The supervisor reconnects on this.
    pub(crate) dropped: Option<u64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HarnessHttpResponse {
    pub status: u16,
    pub body: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenCodeBinary {
    pub path: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfiguredBinary {
    pub path: String,
    pub args: Option<Vec<String>>,
}
