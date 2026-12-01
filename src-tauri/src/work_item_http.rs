//! Shared HTTP plumbing for the work-item integrations.
//!
//! Each provider keeps its own auth, parsing and error wording. What used to
//! be copied five times is the transport: the timeout, whether redirects are
//! followed, the status handling and the paging headers.

use std::io::Read;
use std::time::Duration;

use serde_json::Value;

use crate::error::AppResult;

pub(crate) const HTTP_TIMEOUT: Duration = Duration::from_secs(20);
pub(crate) const USER_AGENT: &str = "KernelCode";

/// Successful work-item responses (issue lists, diffs, GraphQL payloads) are
/// buffered and parsed, so they get a hard cap. 32 MiB fits the largest pages
/// these APIs return while keeping a hostile or broken server from exhausting
/// desktop memory.
pub(crate) const JSON_BODY_MAX_BYTES: usize = 32 * 1024 * 1024;

/// Error responses only feed a human-readable message, so a small slice is
/// enough. The rest is never buffered.
pub(crate) const ERROR_BODY_MAX_BYTES: usize = 64 * 1024;

/// Per-response read caps. Tests shrink these so fixtures stay tiny.
#[derive(Clone, Copy)]
struct Limits {
    success: usize,
    error: usize,
}

const DEFAULT_LIMITS: Limits = Limits {
    success: JSON_BODY_MAX_BYTES,
    error: ERROR_BODY_MAX_BYTES,
};

/// Jira and Linear historically follow redirects; GitLab and Azure do not.
pub(crate) fn agent(follow_redirects: bool) -> ureq::Agent {
    let builder = ureq::AgentBuilder::new().timeout(HTTP_TIMEOUT);
    if follow_redirects {
        builder.build()
    } else {
        builder.redirects(0).build()
    }
}

/// Provider-specific wording for the failure branches of one request.
pub(crate) struct Errors<'a> {
    pub auth: &'a str,
    pub auth_statuses: &'a [u16],
    /// Linear can answer 200 with an auth error inside a GraphQL body.
    pub auth_in_response: bool,
    pub not_found: Option<&'a str>,
    pub unreachable: &'a str,
    pub unreadable: &'a str,
    pub invalid_json: &'a str,
    pub next_page_header: Option<&'a str>,
    pub continuation_header: Option<&'a str>,
}

#[derive(Debug)]
pub(crate) struct Fields {
    pub next_page: bool,
    pub continuation: bool,
}

fn header_present(response: &ureq::Response, name: Option<&str>) -> bool {
    name.is_some_and(|name| {
        response
            .header(name)
            .map(str::trim)
            .is_some_and(|value| !value.is_empty())
    })
}

/// Read a response body.
///
/// `max_bytes` is for callers that want a bounded slice and treat the extra
/// byte as a truncation signal (diffs). When it is `None`, the body is capped
/// at [`JSON_BODY_MAX_BYTES`] and anything larger is rejected before parsing.
/// Error responses are always capped at [`ERROR_BODY_MAX_BYTES`] because they
/// only feed the error message.
pub(crate) fn read_bytes(
    result: Result<ureq::Response, ureq::Error>,
    errors: &Errors<'_>,
    max_bytes: Option<usize>,
    http_error: impl Fn(u16, &str) -> String,
) -> AppResult<(Vec<u8>, Fields)> {
    read_bytes_with_limits(result, errors, max_bytes, DEFAULT_LIMITS, http_error)
}

fn read_bytes_with_limits(
    result: Result<ureq::Response, ureq::Error>,
    errors: &Errors<'_>,
    max_bytes: Option<usize>,
    limits: Limits,
    http_error: impl Fn(u16, &str) -> String,
) -> AppResult<(Vec<u8>, Fields)> {
    let response = match result {
        Ok(response) => response,
        Err(ureq::Error::Status(status, response)) => {
            if errors.auth_statuses.contains(&status) {
                return Err(errors.auth.into());
            }
            if let Some(not_found) = errors.not_found.filter(|_| status == 404) {
                return Err(not_found.into());
            }
            let body = read_error_body(response, limits.error);
            return Err(http_error(status, &body).into());
        }
        Err(_) => return Err(errors.unreachable.into()),
    };
    let status = response.status();
    if errors.auth_in_response && errors.auth_statuses.contains(&status) {
        return Err(errors.auth.into());
    }
    let next_page = header_present(&response, errors.next_page_header);
    let continuation = header_present(&response, errors.continuation_header);
    let ok = (200..300).contains(&status);
    // Errors only feed the message; successful bodies are parsed (or, with
    // `max_bytes`, truncated on purpose for diffs).
    let limit = if ok {
        max_bytes.unwrap_or(limits.success)
    } else {
        limits.error
    };
    let mut bytes = Vec::new();
    response
        .into_reader()
        .take((limit as u64).saturating_add(1))
        .read_to_end(&mut bytes)
        .map_err(|_| errors.unreadable.to_string())?;
    if !ok {
        let body = truncate_body(&bytes, limits.error);
        return Err(http_error(status, &body).into());
    }
    if max_bytes.is_none() && bytes.len() > limit {
        return Err(format!("response too large (maximum {limit} bytes)").into());
    }
    Ok((
        bytes,
        Fields {
            next_page,
            continuation,
        },
    ))
}

/// Read an error body, capping it at `max` bytes (plus one detection byte).
/// A read failure still leaves the status code worth reporting, so whatever
/// arrived is kept.
fn read_error_body(response: ureq::Response, max: usize) -> String {
    let mut bytes = Vec::new();
    let _ = response
        .into_reader()
        .take((max as u64).saturating_add(1))
        .read_to_end(&mut bytes);
    truncate_body(&bytes, max)
}

/// Decode at most `max` bytes and mark truncation without buffering the rest.
fn truncate_body(bytes: &[u8], max: usize) -> String {
    let cut = bytes.len().min(max);
    let mut body = String::from_utf8_lossy(&bytes[..cut]).into_owned();
    if bytes.len() > max {
        body.push('…');
    }
    body
}

/// Read and parse JSON, rejecting successful bodies above
/// [`JSON_BODY_MAX_BYTES`] before they reach `serde_json`.
pub(crate) fn read_json(
    result: Result<ureq::Response, ureq::Error>,
    errors: &Errors<'_>,
    http_error: impl Fn(u16, &str) -> String,
) -> AppResult<(Value, Fields)> {
    read_json_with_limits(result, errors, DEFAULT_LIMITS, http_error)
}

fn read_json_with_limits(
    result: Result<ureq::Response, ureq::Error>,
    errors: &Errors<'_>,
    limits: Limits,
    http_error: impl Fn(u16, &str) -> String,
) -> AppResult<(Value, Fields)> {
    let (bytes, fields) = read_bytes_with_limits(result, errors, None, limits, http_error)?;
    let body = String::from_utf8(bytes).map_err(|_| errors.unreadable.to_string())?;
    let value = serde_json::from_str(&body).map_err(|_| errors.invalid_json.to_string())?;
    Ok((value, fields))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;
    use std::sync::{Arc, Mutex};
    use std::thread;

    /// Tiny caps so the fixtures stay small; production uses the constants.
    const TEST_LIMITS: Limits = Limits {
        success: 1024,
        error: 256,
    };

    /// Serve one HTTP response and return its URL plus the server thread.
    /// Writing the body is best-effort: a client that stops at its cap will
    /// reset the connection mid-body, which is exactly the point.
    fn serve_once(status_line: &'static str, body: Vec<u8>) -> (String, thread::JoinHandle<()>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/", listener.local_addr().unwrap());
        let server = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut reader = BufReader::new(&mut stream);
            let mut request = String::new();
            while reader.read_line(&mut request).unwrap() > 0 {
                if request.ends_with("\r\n\r\n") || request.ends_with("\n\n") {
                    break;
                }
            }
            let head = format!(
                "{status_line}\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n",
                body.len()
            );
            stream.write_all(head.as_bytes()).unwrap();
            let _ = stream.write_all(&body);
        });
        (url, server)
    }

    fn policy() -> Errors<'static> {
        Errors {
            auth: "bad token",
            auth_statuses: &[401, 403],
            auth_in_response: false,
            not_found: Some("not found"),
            unreachable: "unreachable",
            unreadable: "unreadable",
            invalid_json: "invalid json",
            next_page_header: Some("X-Next-Page"),
            continuation_header: Some("x-ms-continuationtoken"),
        }
    }

    fn fail(status: u16, body: &str, expected: &str) {
        ureq::is_test(true);
        let response = ureq::Response::new(status, "", body).unwrap();
        let error = read_json(
            Err(ureq::Error::Status(status, response)),
            &policy(),
            |status, _| format!("request failed ({status})"),
        )
        .unwrap_err();
        assert_eq!(error.to_string(), expected);
    }

    #[test]
    fn auth_statuses_take_the_provider_wording() {
        fail(401, "", "bad token");
        fail(403, "", "bad token");
    }

    #[test]
    fn not_found_takes_the_provider_wording() {
        fail(404, "", "not found");
    }

    #[test]
    fn other_statuses_use_the_provider_error_builder() {
        fail(503, "down", "request failed (503)");
    }

    #[test]
    fn reads_json_and_paging_headers_from_a_live_response() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/", listener.local_addr().unwrap());
        let server = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut reader = BufReader::new(&mut stream);
            let mut request = String::new();
            while reader.read_line(&mut request).unwrap() > 0 {
                if request.ends_with("\r\n\r\n") || request.ends_with("\n\n") {
                    break;
                }
            }
            stream
                .write_all(
                    b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nX-Next-Page: 2\r\nContent-Length: 14\r\n\r\n{\"value\":\"ok\"}",
                )
                .unwrap();
        });
        let (value, fields) = read_json(agent(false).get(&url).call(), &policy(), |status, _| {
            format!("request failed ({status})")
        })
        .unwrap();
        assert_eq!(value["value"], "ok");
        assert!(fields.next_page);
        assert!(!fields.continuation);
        server.join().unwrap();
    }

    #[test]
    fn caps_the_body_and_reports_truncation_without_parsing_it() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/", listener.local_addr().unwrap());
        let server = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut reader = BufReader::new(&mut stream);
            let mut request = String::new();
            while reader.read_line(&mut request).unwrap() > 0 {
                if request.ends_with("\r\n\r\n") || request.ends_with("\n\n") {
                    break;
                }
            }
            stream
                .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 12\r\n\r\nabcdefghijkl")
                .unwrap();
        });
        let (bytes, _) = read_bytes(
            agent(false).get(&url).call(),
            &policy(),
            Some(4),
            |status, _| format!("request failed ({status})"),
        )
        .unwrap();
        assert_eq!(bytes, b"abcde");
        server.join().unwrap();
    }

    #[test]
    fn rejects_json_bodies_over_the_cap_before_parsing_them() {
        let body = format!(r#"{{"value":"{}"}}"#, "a".repeat(TEST_LIMITS.success * 8)).into_bytes();
        let (url, server) = serve_once("HTTP/1.1 200 OK", body);
        let error = read_json_with_limits(
            agent(false).get(&url).call(),
            &policy(),
            TEST_LIMITS,
            |status, _| format!("request failed ({status})"),
        )
        .unwrap_err();
        assert!(
            error.to_string().contains("response too large"),
            "unexpected error: {error}"
        );
        server.join().unwrap();
    }

    #[test]
    fn rejects_raw_bodies_over_the_cap_before_returning_them() {
        let body = format!(r#"{{"value":"{}"}}"#, "a".repeat(TEST_LIMITS.success * 8)).into_bytes();
        let (url, server) = serve_once("HTTP/1.1 200 OK", body);
        let error = read_bytes_with_limits(
            agent(false).get(&url).call(),
            &policy(),
            None,
            TEST_LIMITS,
            |status, _| format!("request failed ({status})"),
        )
        .unwrap_err();
        assert!(
            error.to_string().contains("response too large"),
            "unexpected error: {error}"
        );
        server.join().unwrap();
    }

    #[test]
    fn caps_error_bodies_and_keeps_the_status() {
        let body = "boom ".repeat(16 * 1024).into_bytes();
        let (url, server) = serve_once("HTTP/1.1 500 Internal Server Error", body);
        let seen = Arc::new(Mutex::new(String::new()));
        let captured = Arc::clone(&seen);
        let error = read_json_with_limits(
            agent(false).get(&url).call(),
            &policy(),
            TEST_LIMITS,
            move |status, body| {
                *captured.lock().unwrap() = body.to_owned();
                format!("request failed ({status})")
            },
        )
        .unwrap_err();
        assert_eq!(error.to_string(), "request failed (500)");
        let body = seen.lock().unwrap();
        assert_eq!(body.len(), TEST_LIMITS.error + '…'.len_utf8());
        assert!(body.starts_with("boom boom"), "{body}");
        assert!(body.ends_with('…'), "{body}");
        drop(body);
        server.join().unwrap();
    }
}
