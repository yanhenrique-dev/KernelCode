//! Wire types and the fetched resource carried between link preview layers.

use serde::Serialize;
use url::Url;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkPreviewMetadata {
    pub(super) title: Option<String>,
    pub(super) favicon_data_url: Option<String>,
}

pub(super) struct FetchedResource {
    pub(super) final_url: Url,
    pub(super) content_type: Option<String>,
    pub(super) bytes: Vec<u8>,
}
