//! The link preview Tauri command.
//!
//! The fetch, parsing and icon work is delegated to the sibling modules; this
//! layer keeps the original command signature, spawn_blocking hop and error
//! wording.

use crate::error::AppResult;

use super::http::{fetch_icon_data_url, fetch_resource, is_http_url, MAX_PAGE_BYTES};
use super::model::LinkPreviewMetadata;
use super::parse::{document_icon_href, document_title, is_html, parse_public_url};

/// Fetch metadata in the native host so the webview's deliberately narrow CSP
/// can remain intact. Every hop is checked before a request is made.
#[tauri::command]
pub async fn fetch_link_preview(url: String) -> AppResult<LinkPreviewMetadata> {
    tauri::async_runtime::spawn_blocking(move || fetch_link_preview_sync(&url))
        .await
        .map_err(|error| error.to_string())?
}

fn fetch_link_preview_sync(raw: &str) -> AppResult<LinkPreviewMetadata> {
    let url = parse_public_url(raw)?;
    let page = fetch_resource(url, "text/html,application/xhtml+xml;q=0.9", MAX_PAGE_BYTES)?;
    if !is_html(&page.content_type) {
        return Ok(LinkPreviewMetadata {
            title: None,
            favicon_data_url: None,
        });
    }

    let html = String::from_utf8_lossy(&page.bytes);
    let title = document_title(&html);
    let default_icon = page
        .final_url
        .join("/favicon.ico")
        .map_err(|_| "Could not resolve this site's icon".to_string())?;
    let linked_icon = document_icon_href(&html)
        .and_then(|href| page.final_url.join(&href).ok())
        .filter(is_http_url);

    let favicon_data_url = linked_icon
        .and_then(fetch_icon_data_url)
        .or_else(|| fetch_icon_data_url(default_icon));

    Ok(LinkPreviewMetadata {
        title,
        favicon_data_url,
    })
}
