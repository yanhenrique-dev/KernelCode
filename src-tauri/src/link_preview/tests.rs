use std::net::SocketAddr;

use ureq::Resolver;
use url::Url;

use super::http::{is_public_ip, validate_public_target, PinnedResolver};
use super::parse::{document_icon_href, document_title, image_mime, parse_public_url};

#[test]
fn reads_social_title_and_icon_attributes_in_any_order() {
    let html = r#"
      <html><head>
        <title>Fallback &amp; title</title>
        <meta content="A nicer &quot;title&quot;" property="og:title">
        <link href="/assets/icon.png" sizes="32x32" rel="shortcut icon">
      </head></html>
    "#;
    assert_eq!(document_title(html).as_deref(), Some("A nicer \"title\""));
    assert_eq!(
        document_icon_href(html).as_deref(),
        Some("/assets/icon.png")
    );
}

#[test]
fn falls_back_to_the_document_title() {
    let html = "<TITLE>  Example <b>docs</b> &amp; API  </TITLE>";
    assert_eq!(document_title(html).as_deref(), Some("Example docs & API"));
}

#[test]
fn accepts_svg_icons_by_magic_and_content_type() {
    assert_eq!(
        image_mime(Some("image/svg+xml"), b"<?xml version=\"1.0\"?><svg/>"),
        Some("image/svg+xml")
    );
    assert_eq!(
        image_mime(None, b"<svg xmlns=\"http://www.w3.org/2000/svg\"/>"),
        Some("image/svg+xml")
    );
    // An HTML error page must not pass as an icon.
    assert_eq!(image_mime(Some("text/html"), b"<!DOCTYPE html>"), None);
}

#[test]
fn rejects_local_and_special_networks() {
    for address in [
        "127.0.0.1",
        "10.0.0.1",
        "169.254.1.1",
        "172.20.1.1",
        "192.168.1.1",
        "100.64.0.1",
        "192.0.2.1",
        "::1",
        "::127.0.0.1",
        "::ffff:127.0.0.1",
        "fc00::1",
        "fe80::1",
        "64:ff9b::a9fe:a9fe",
        "2002:7f00:1::",
        "2001:0:4136:e378:8000:63bf:3fff:fdd2",
    ] {
        assert!(!is_public_ip(address.parse().unwrap()), "{address}");
    }
    assert!(is_public_ip("8.8.8.8".parse().unwrap()));
    assert!(is_public_ip("2606:4700:4700::1111".parse().unwrap()));
}

#[test]
fn pins_literal_addresses_into_the_resolver() {
    let url = Url::parse("http://8.8.8.8/page").unwrap();
    assert_eq!(
        validate_public_target(&url).unwrap(),
        vec!["8.8.8.8:80".parse::<SocketAddr>().unwrap()]
    );
    assert!(validate_public_target(&Url::parse("http://127.0.0.1/").unwrap()).is_err());
}

#[test]
fn pinned_resolver_never_queries_dns_again() {
    let address: SocketAddr = "93.184.216.34:443".parse().unwrap();
    let resolver = PinnedResolver(vec![address]);
    for netloc in ["example.com:443", "rebind.example:443"] {
        assert_eq!(resolver.resolve(netloc).unwrap(), vec![address]);
    }
}

#[test]
fn accepts_only_plain_http_urls() {
    assert!(parse_public_url("file:///tmp/page.html").is_err());
    assert!(parse_public_url("https://user:secret@example.com").is_err());
    assert!(parse_public_url("http://localhost:3000").is_err());
    assert!(parse_public_url("http://[::1]:3000").is_err());
}
