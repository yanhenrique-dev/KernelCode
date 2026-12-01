//! Chrome injected into the sandboxed pages the app renders: the theme the app
//! posts, an inert-link handler, and (for the artifact cards) the content
//! height.

/// Runs first in every page: applies the theme the app posts, reports the
/// content height so the frame can fit it, and keeps links inert.
pub(crate) const HTML_BOOTSTRAP: &str = r#"<script>(function(){var s=document.createElement("style"),c=document.currentScript,h;c.parentNode.insertBefore(s,c.nextSibling);var base="html{background:var(--background);color:var(--foreground);font-family:var(--font-sans)}body{margin:0}";s.textContent=base;function post(m){if(parent!==window)parent.postMessage(m,"*");}window.addEventListener("message",function(e){var d=e.data;if(e.source!==parent||!d||d.type!=="kernelcode:theme"||!d.vars)return;var css=":root{color-scheme:"+(d.scheme==="light"?"light":"dark")+";";for(var k in d.vars)if(/^--[a-z0-9-]+$/.test(k))css+=k+":"+String(d.vars[k]).replace(/[;{}<>]/g,"")+";";s.textContent=css+"}"+base;});document.addEventListener("click",function(e){var a=e.target&&e.target.closest?e.target.closest("a[href]"):null;if(a)e.preventDefault();},true);function size(){var r=document.documentElement,v=Math.ceil(r.scrollHeight>r.clientHeight?r.scrollHeight:r.getBoundingClientRect().height);if(v===h)return;h=v;post({type:"kernelcode:height",height:v});}if(window.ResizeObserver){var o=new ResizeObserver(size);o.observe(document.documentElement);document.addEventListener("DOMContentLoaded",function(){if(document.body)o.observe(document.body);});}window.addEventListener("load",size);document.addEventListener("DOMContentLoaded",size);post({type:"kernelcode:ready"});})();</script>"#;

/// Inserts the bootstrap at the start of `<head>`, else after `<html>` or the
/// doctype. Never before the doctype, which would switch to quirks mode.
pub(crate) fn with_bootstrap(body: &str) -> String {
    // ASCII lowercasing keeps byte offsets, so they index into `body`.
    let lower = body.to_ascii_lowercase();
    // A comment may mention `<head>` or `<html>` without opening the element.
    let searchable = mask_comments(&lower);
    let at = tag_end(&searchable, "<head")
        .or_else(|| tag_end(&searchable, "<html"))
        .unwrap_or_else(|| after_doctype(&lower));
    let mut page = String::with_capacity(body.len() + HTML_BOOTSTRAP.len());
    page.push_str(&body[..at]);
    page.push_str(HTML_BOOTSTRAP);
    page.push_str(&body[at..]);
    page
}

/// Blanks out HTML comments without changing byte length, so tag offsets still
/// point into the original page.
fn mask_comments(source: &str) -> String {
    let mut masked = String::with_capacity(source.len());
    let mut rest = source;
    while let Some(start) = rest.find("<!--") {
        masked.push_str(&rest[..start]);
        let comment = &rest[start..];
        match comment.find("-->") {
            Some(end) => {
                masked.push_str(&" ".repeat(end + 3));
                rest = &comment[end + 3..];
            }
            None => {
                masked.push_str(&" ".repeat(comment.len()));
                rest = "";
            }
        }
    }
    masked.push_str(rest);
    masked
}

/// The byte just past the doctype, skipping leading space and comments; never
/// before the BOM. A missing doctype leaves the injection at the BOM.
fn after_doctype(lower: &str) -> usize {
    let bom = if lower.starts_with('\u{feff}') {
        '\u{feff}'.len_utf8()
    } else {
        0
    };
    let mut index = bom;
    loop {
        while lower
            .as_bytes()
            .get(index)
            .is_some_and(|byte| byte.is_ascii_whitespace())
        {
            index += 1;
        }
        if !lower[index..].starts_with("<!--") {
            break;
        }
        match lower[index..].find("-->") {
            Some(end) => index += end + 3,
            None => return bom,
        }
    }
    if lower[index..].starts_with("<!doctype") {
        return lower[index..]
            .find('>')
            .map(|end| index + end + 1)
            .unwrap_or(bom);
    }
    bom
}

/// The byte just past the first opening `name` tag, skipping longer names
/// such as `<header>` for `<head>`.
fn tag_end(lower: &str, name: &str) -> Option<usize> {
    let mut from = 0;
    while let Some(found) = lower[from..].find(name) {
        let start = from + found;
        let next = start + name.len();
        match lower.as_bytes().get(next) {
            Some(b'>' | b'/') | Some(b' ' | b'\t' | b'\n' | b'\r' | b'\x0c') => {
                return lower[next..].find('>').map(|end| next + end + 1);
            }
            _ => from = next,
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_bootstrap_keeps_links_inert_without_an_open_link_message() {
        assert!(HTML_BOOTSTRAP.contains("preventDefault"));
        assert!(!HTML_BOOTSTRAP.contains("kernelcode:open-link"));
        assert!(!with_bootstrap("<a href=\"https://example.com\">x</a>")
            .contains("kernelcode:open-link"));
    }

    #[test]
    fn bootstrap_goes_first_in_head_and_never_before_the_doctype() {
        let page = with_bootstrap("<!DOCTYPE html><html><HEAD><title>x</title></HEAD></html>");
        assert!(page.starts_with("<!DOCTYPE html><html><HEAD><script>"));
        let page = with_bootstrap("<!doctype html>\n<body><header>x</header></body>");
        assert!(page.starts_with("<!doctype html><script>"));
        let page = with_bootstrap("<html lang=\"en\"><body></body></html>");
        assert!(page.starts_with("<html lang=\"en\"><script>"));
        let page = with_bootstrap("<div>fragment</div>");
        assert!(page.starts_with("<script>"));
        assert!(page.ends_with("</script><div>fragment</div>"));
    }

    #[test]
    fn comments_do_not_look_like_the_page_head() {
        let page = with_bootstrap(
            "<!-- <head> --><!doctype html><html><head><title>x</title></head></html>",
        );
        assert!(page.starts_with("<!-- <head> --><!doctype html><html><head><script>"));

        let page = with_bootstrap("<!-- note --><div>fragment</div>");
        assert!(page.ends_with("</script><!-- note --><div>fragment</div>"));
    }

    #[test]
    fn the_bootstrap_stays_after_the_bom_and_doctype() {
        let page = with_bootstrap("\u{feff}<!doctype html><body>x</body>");
        assert!(page.starts_with("\u{feff}<!doctype html><script>"));

        let page = with_bootstrap("<!-- x -->\n<!doctype html><body>x</body>");
        assert!(page.starts_with("<!-- x -->\n<!doctype html><script>"));
    }
}
