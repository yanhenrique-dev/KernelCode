use serde_json::Value;

pub(crate) fn session_search_text(title: &str, blocks: &Value) -> String {
    let mut out = title.to_lowercase();
    for block in blocks.as_array().into_iter().flatten() {
        let text = search_text(block);
        if text.is_empty() {
            continue;
        }
        out.push('\n');
        out.push_str(&text);
    }
    out
}

pub(super) fn search_text(block: &Value) -> String {
    if !matches!(
        block["role"].as_str(),
        Some("user" | "assistant" | "tool" | "tasks" | "plan" | "image")
    ) {
        return String::new();
    }
    [
        block["text"].as_str(),
        block["tool"]["title"].as_str(),
        block["image"]["name"].as_str(),
        block["image"]["alt"].as_str(),
        block["tool"]["detail"].as_str(),
        block["tool"]["preview"]["query"].as_str(),
        block["tool"]["preview"]["path"].as_str(),
        block["tool"]["preview"]["output"].as_str(),
        block["tool"]["preview"]["title"].as_str(),
    ]
    .into_iter()
    .flatten()
    .collect::<Vec<_>>()
    .join("\n")
    .to_lowercase()
}
