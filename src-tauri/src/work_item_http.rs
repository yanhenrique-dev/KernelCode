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

/// Read a response body, capping it at `max_bytes` (plus one byte to detect
/// truncation) when the caller only needs a bounded slice, such as a diff.
pub(crate) fn read_bytes(
    result: Result<ureq::Response, ureq::Error>,
    errors: &Errors<'_>,
    max_bytes: Option<usize>,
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
            let body = response.into_string().unwrap_or_default();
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
    let mut bytes = Vec::new();
    let read_result = match max_bytes {
        Some(max) => response
            .into_reader()
            .take((max as u64).saturating_add(1))
            .read_to_end(&mut bytes),
        None => response.into_reader().read_to_end(&mut bytes),
    };
    read_result.map_err(|_| errors.unreadable.to_string())?;
    if !(200..300).contains(&status) {
        let body = String::from_utf8_lossy(&bytes);
        return Err(http_error(status, &body).into());
    }
    Ok((
        bytes,
        Fields {
            next_page,
            continuation,
        },
    ))
}

pub(crate) fn read_json(
    result: Result<ureq::Response, ureq::Error>,
    errors: &Errors<'_>,
    http_error: impl Fn(u16, &str) -> String,
) -> AppResult<(Value, Fields)> {
    let (bytes, fields) = read_bytes(result, errors, None, http_error)?;
    let body = String::from_utf8(bytes).map_err(|_| errors.unreadable.to_string())?;
    let value = serde_json::from_str(&body).map_err(|_| errors.invalid_json.to_string())?;
    Ok((value, fields))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;
    use std::thread;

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
}
