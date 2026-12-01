//! HTTP fetching for link previews: limits, redirects and public targets.
//!
//! Every hop is resolved and validated before its request is made, and the
//! validated addresses are pinned into the agent.

use std::io::Read;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr, ToSocketAddrs};
use std::time::Duration;

use base64::Engine;
use url::{Host, Url};

use crate::error::AppResult;

use super::model::FetchedResource;
use super::parse::image_mime;

pub(super) const HTTP_TIMEOUT: Duration = Duration::from_secs(7);
const MAX_REDIRECTS: usize = 5;
pub(super) const MAX_PAGE_BYTES: usize = 512 * 1024;
const MAX_ICON_BYTES: usize = 256 * 1024;
const USER_AGENT: &str = "Mozilla/5.0 (compatible; KernelCode-LinkPreview/1.0)";

pub(super) fn fetch_icon_data_url(url: Url) -> Option<String> {
    let icon = fetch_resource(url, "image/*,*/*;q=0.1", MAX_ICON_BYTES).ok()?;
    let mime = image_mime(icon.content_type.as_deref(), &icon.bytes)?;
    let encoded = base64::engine::general_purpose::STANDARD.encode(icon.bytes);
    Some(format!("data:{mime};base64,{encoded}"))
}

pub(super) fn fetch_resource(
    mut url: Url,
    accept: &str,
    max_bytes: usize,
) -> AppResult<FetchedResource> {
    for _ in 0..=MAX_REDIRECTS {
        // Resolve once and pin the validated addresses into the agent, so the
        // connection cannot land on a private IP from a second DNS answer.
        let addresses = validate_public_target(&url)?;
        let agent = ureq::AgentBuilder::new()
            .timeout(HTTP_TIMEOUT)
            .redirects(0)
            .resolver(PinnedResolver(addresses))
            .build();
        let response = match agent
            .get(url.as_str())
            .set("Accept", accept)
            .set("User-Agent", USER_AGENT)
            .call()
        {
            Ok(response) => response,
            Err(ureq::Error::Status(status, response)) if is_redirect(status) => response,
            Err(ureq::Error::Status(status, _)) => {
                return Err(format!("Link preview request failed ({status})").into());
            }
            Err(_) => return Err("Could not load link preview".into()),
        };

        if is_redirect(response.status()) {
            let location = response
                .header("Location")
                .ok_or_else(|| "Link preview redirect has no destination".to_string())?;
            url = url
                .join(location)
                .map_err(|_| "Link preview redirect is invalid".to_string())?;
            if !is_http_url(&url) {
                return Err("Link preview redirect is not HTTP".into());
            }
            continue;
        }

        if !(200..300).contains(&response.status()) {
            return Err(format!("Link preview request failed ({})", response.status()).into());
        }
        if let Some(length) = response
            .header("Content-Length")
            .and_then(|value| value.parse::<usize>().ok())
        {
            if length > max_bytes {
                return Err("Link preview response is too large".into());
            }
        }
        let content_type = response.header("Content-Type").map(str::to_string);
        let mut reader = response.into_reader().take(max_bytes as u64 + 1);
        let mut bytes = Vec::new();
        reader
            .read_to_end(&mut bytes)
            .map_err(|_| "Could not read link preview".to_string())?;
        if bytes.len() > max_bytes {
            return Err("Link preview response is too large".into());
        }
        return Ok(FetchedResource {
            final_url: url,
            content_type,
            bytes,
        });
    }

    Err("Too many link preview redirects".into())
}

pub(super) fn is_http_url(url: &Url) -> bool {
    url.scheme() == "https" || url.scheme() == "http"
}

pub(super) fn validate_public_target(url: &Url) -> AppResult<Vec<SocketAddr>> {
    if !is_http_url(url) || !url.username().is_empty() || url.password().is_some() {
        return Err("Link preview target is invalid".into());
    }
    let host = match url
        .host()
        .ok_or_else(|| "Link preview target is invalid".to_string())?
    {
        Host::Ipv4(ip) => IpAddr::V4(ip),
        Host::Ipv6(ip) => IpAddr::V6(ip),
        Host::Domain(host) => {
            let host = host.trim_end_matches('.').to_ascii_lowercase();
            if host == "localhost" || host.ends_with(".localhost") || host.ends_with(".local") {
                return Err("Local addresses cannot be previewed".into());
            }
            let port = url
                .port_or_known_default()
                .ok_or_else(|| "Link preview target has no port".to_string())?;
            let addresses: Vec<_> = (host.as_str(), port)
                .to_socket_addrs()
                .map_err(|_| "Could not resolve link preview host".to_string())?
                .collect();
            if addresses.is_empty() || addresses.iter().any(|address| !is_public_ip(address.ip())) {
                return Err("Private addresses cannot be previewed".into());
            }
            return Ok(addresses);
        }
    };

    let port = url
        .port_or_known_default()
        .ok_or_else(|| "Link preview target has no port".to_string())?;
    public_ip_address(host, port).map(|address| vec![address])
}

/// ureq resolves the host again for each connection. Returning only the
/// addresses validated just before the request closes the rebinding window.
pub(super) struct PinnedResolver(pub(super) Vec<SocketAddr>);

impl ureq::Resolver for PinnedResolver {
    fn resolve(&self, _netloc: &str) -> std::io::Result<Vec<SocketAddr>> {
        Ok(self.0.clone())
    }
}

fn public_ip_address(ip: IpAddr, port: u16) -> AppResult<SocketAddr> {
    if is_public_ip(ip) {
        Ok(SocketAddr::new(ip, port))
    } else {
        Err("Private addresses cannot be previewed".into())
    }
}

pub(super) fn is_public_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => is_public_ipv4(ip),
        IpAddr::V6(ip) => is_public_ipv6(ip),
    }
}

fn is_public_ipv4(ip: Ipv4Addr) -> bool {
    let [a, b, c, _] = ip.octets();
    !(a == 0
        || a == 10
        || a == 127
        || (a == 100 && (64..=127).contains(&b))
        || (a == 169 && b == 254)
        || (a == 172 && (16..=31).contains(&b))
        || (a == 192 && b == 0 && c == 0)
        || (a == 192 && b == 0 && c == 2)
        || (a == 192 && b == 168)
        || (a == 198 && (b == 18 || b == 19))
        || (a == 198 && b == 51 && c == 100)
        || (a == 203 && b == 0 && c == 113)
        || a >= 224)
}

fn is_public_ipv6(ip: Ipv6Addr) -> bool {
    if let Some(ipv4) = ip.to_ipv4() {
        return is_public_ipv4(ipv4);
    }
    let segments = ip.segments();
    if ip.is_unspecified()
        || ip.is_loopback()
        || ip.is_multicast()
        || segments[0] & 0xfe00 == 0xfc00
        || segments[0] & 0xffc0 == 0xfe80
        || segments[0] & 0xffc0 == 0xfec0
        || (segments[0] == 0x2001 && segments[1] == 0x0db8)
    {
        return false;
    }
    // IPv6 transition ranges embed an IPv4 destination. NAT64 can reach
    // 127.0.0.1 or 169.254.169.254 through a public-looking IPv6 literal.
    if segments[0] == 0x0064 && segments[1] == 0xff9b {
        return false;
    }
    if segments[0] == 0x2002 {
        let embedded = std::net::Ipv4Addr::new(
            (segments[1] >> 8) as u8,
            segments[1] as u8,
            (segments[2] >> 8) as u8,
            segments[2] as u8,
        );
        return is_public_ipv4(embedded);
    }
    // Teredo embeds the destination in an obfuscated form.
    !(segments[0] == 0x2001 && segments[1] == 0)
}

fn is_redirect(status: u16) -> bool {
    matches!(status, 301 | 302 | 303 | 307 | 308)
}
