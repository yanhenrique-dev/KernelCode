use super::{
    exec_capture, is_resolved_harness_binary, mpsc, run_output_batcher, thread, AppError,
    AppHandle, AppResult, Arc, AtomicBool, BoundedLine, BufRead, BufReader, Duration, Emitter,
    HarnessHost, HarnessHttpResponse, HarnessSseBatch, HarnessSseEnd, HashMap, LiveSse, Manager,
    Mutex, Ordering, State, SSE_END_EVENT, SSE_EVENT, SSE_FRAME_MAX_BYTES, SSE_QUEUE_CAP,
    SSE_READ_TIMEOUT,
};

/// A line only needs to hold one whole `data:` payload plus its prefix and
/// EOL. Anything longer is dropped as one frame instead of being buffered.
const SSE_LINE_MAX_BYTES: usize = SSE_FRAME_MAX_BYTES + 64;

/// ureq writes the method into the request line verbatim. A method supplied by
/// the renderer must be a single HTTP token: otherwise a value containing CR/LF
/// or a space could inject headers or a second request into the loopback
/// service, which also carries the bound Basic credential. Header names and
/// values are validated by ureq before the request is sent; the method is not.
fn valid_http_method(method: &str) -> bool {
    !method.is_empty()
        && method.bytes().all(|byte| {
            byte.is_ascii_alphanumeric()
                || matches!(
                    byte,
                    b'!' | b'#'
                        | b'$'
                        | b'%'
                        | b'&'
                        | b'\''
                        | b'*'
                        | b'+'
                        | b'-'
                        | b'.'
                        | b'^'
                        | b'_'
                        | b'`'
                        | b'|'
                        | b'~'
                )
        })
}

/// Same batching, over a bounded queue: producers use `try_send` and drop the
/// item once the queue (and the far end) has fallen behind.
pub(crate) fn spawn_sse_batcher<F>(emit: F) -> (mpsc::SyncSender<String>, mpsc::Receiver<()>)
where
    F: FnMut(Vec<String>) + Send + 'static,
{
    let (tx, rx) = mpsc::sync_channel::<String>(SSE_QUEUE_CAP);
    let (done_tx, done_rx) = mpsc::channel();
    thread::spawn(move || run_output_batcher(rx, done_tx, emit));
    (tx, done_rx)
}

pub(crate) const NO_SERVICE_PASSWORD: &str = "harness.opencode.no_service_password";

/// Loopback credentials for the OpenCode background service, keyed by origin.
/// The renderer never sees the secret: it asks Rust to bind a service and then
/// flags its HTTP/SSE calls, which get the Basic header here.
#[derive(Default)]
pub(crate) struct OpenCodeServiceAuth {
    headers: Mutex<HashMap<String, String>>,
}

impl OpenCodeServiceAuth {
    fn credential(&self, url: &str) -> AppResult<String> {
        let origin = service_origin(url)?;
        self.headers
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .get(&origin)
            .cloned()
            .ok_or("OpenCode service credential is not bound")
            .map_err(AppError::from)
    }
}

/// Scheme + host + port for credential lookup; the path must not matter.
pub(crate) fn loopback_url(url: &str) -> AppResult<url::Url> {
    let parsed = url::Url::parse(url).map_err(|error| format!("Invalid service URL: {error}"))?;
    if parsed.scheme() != "http" {
        return Err("OpenCode HTTP is limited to http on localhost".into());
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("OpenCode service URLs cannot carry user information".into());
    }
    let loopback = match parsed.host() {
        Some(url::Host::Domain(host)) => host.eq_ignore_ascii_case("localhost"),
        Some(url::Host::Ipv4(address)) => address.is_loopback(),
        Some(url::Host::Ipv6(address)) => address.is_loopback(),
        None => false,
    };
    if !loopback {
        return Err("OpenCode HTTP is limited to localhost".into());
    }
    Ok(parsed)
}

pub(crate) fn service_origin(url: &str) -> AppResult<String> {
    let parsed = loopback_url(url)?;
    Ok(parsed.origin().ascii_serialization())
}

pub(crate) fn basic_auth_header(password: &str) -> String {
    use base64::Engine;
    let encoded = base64::engine::general_purpose::STANDARD.encode(format!("opencode:{password}"));
    format!("Basic {encoded}")
}

/// Resolve and store the background service credential for `url`. The command
/// returns nothing secret; the password only lives in this process.
#[tauri::command]
pub(crate) async fn harness_bind_opencode_service(
    auth: State<'_, OpenCodeServiceAuth>,
    url: String,
    binary_path: String,
    cwd: Option<String>,
) -> AppResult<()> {
    let url = loopback_url(&url)?.to_string();
    // The renderer hands back the path a resolver returned, which is either
    // the default lookup or a validated configured override; accept both.
    let resolved = is_resolved_harness_binary(&binary_path, Some("opencode"), None)
        || is_resolved_harness_binary(&binary_path, Some("opencode"), Some(&binary_path));
    if !resolved {
        return Err("harness_bind_opencode_service: not a resolved harness CLI".into());
    }
    let origin = service_origin(&url)?;
    let password = tauri::async_runtime::spawn_blocking(move || {
        let args = ["service", "get", "password"].map(str::to_string);
        exec_capture(&binary_path, &args, cwd.as_deref())
    })
    .await
    .map_err(|error| error.to_string())??;
    let password = password.trim();
    if password.is_empty() {
        return Err(NO_SERVICE_PASSWORD.to_string().into());
    }
    auth.headers
        .lock()
        .unwrap_or_else(|error| error.into_inner())
        .insert(origin, basic_auth_header(password));
    Ok(())
}

#[tauri::command]
pub(crate) async fn harness_http(
    auth: State<'_, OpenCodeServiceAuth>,
    url: String,
    method: String,
    headers: Option<HashMap<String, String>>,
    body: Option<String>,
    timeout_ms: Option<u64>,
    opencode_auth: Option<bool>,
) -> AppResult<HarnessHttpResponse> {
    let url = loopback_url(&url)?.to_string();
    let service_header = match opencode_auth {
        Some(true) => Some(auth.credential(&url)?),
        _ => None,
    };
    tauri::async_runtime::spawn_blocking(move || {
        harness_http_blocking(
            &url,
            &method,
            headers.as_ref(),
            body.as_deref(),
            timeout_ms,
            service_header.as_deref(),
        )
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

/// One request over the loopback transport. Redirects are never followed: a
/// 3xx could carry the request, and the service credential, to another origin
/// than the one the loopback guard approved.
pub(crate) fn harness_http_blocking(
    url: &str,
    method: &str,
    headers: Option<&HashMap<String, String>>,
    body: Option<&str>,
    timeout_ms: Option<u64>,
    service_header: Option<&str>,
) -> AppResult<HarnessHttpResponse> {
    if !valid_http_method(method) {
        return Err("Invalid HTTP method".into());
    }
    let timeout = Duration::from_millis(timeout_ms.unwrap_or(30_000).max(1));
    let agent = ureq::AgentBuilder::new()
        .timeout(timeout)
        .redirects(0)
        .build();
    let mut request = agent.request(method, url);
    if let Some(header) = service_header {
        request = request.set("Authorization", header);
    }
    if let Some(headers) = headers {
        for (key, value) in headers {
            request = request.set(key, value);
        }
    }
    let result = match body {
        Some(payload) => request.send_string(payload),
        None => request.call(),
    };
    match result {
        Ok(response) => read_http_response(response),
        Err(ureq::Error::Status(status, response)) => {
            let body = response.into_string().unwrap_or_default();
            Ok(HarnessHttpResponse { status, body })
        }
        Err(error) => Err(format!("OpenCode HTTP failed: {error}").into()),
    }
}

#[tauri::command]
pub(crate) fn harness_sse_open(
    app: AppHandle,
    host: State<HarnessHost>,
    auth: State<OpenCodeServiceAuth>,
    session_id: String,
    url: String,
    headers: Option<HashMap<String, String>>,
    opencode_auth: Option<bool>,
) -> AppResult<()> {
    let url = loopback_url(&url)?.to_string();
    let service_header = match opencode_auth {
        Some(true) => Some(auth.credential(&url)?),
        _ => None,
    };
    host.stop_sse(&session_id);
    let stop = Arc::new(AtomicBool::new(false));
    let stream = Arc::new(LiveSse {
        stop: Arc::clone(&stop),
    });
    host.insert_sse(session_id.clone(), Arc::clone(&stream));

    thread::spawn(move || {
        let agent = ureq::AgentBuilder::new()
            .timeout_connect(Duration::from_secs(10))
            .timeout_read(SSE_READ_TIMEOUT)
            .timeout_write(Duration::from_secs(30))
            .redirects(0)
            .build();
        let mut request = agent.get(&url).set("Accept", "text/event-stream");
        if let Some(header) = &service_header {
            request = request.set("Authorization", header);
        }
        if let Some(headers) = &headers {
            for (key, value) in headers {
                request = request.set(key, value);
            }
        }
        let result = request.call();
        if stop.load(Ordering::SeqCst) {
            emit_end_if_current(&app, &session_id, &stream, None, None);
            return;
        }
        match result {
            Ok(response) => {
                let reader = BufReader::new(response.into_reader());
                let events_app = app.clone();
                let events_id = session_id.clone();
                let (tx, drained) = spawn_sse_batcher(move |events| {
                    let _ = events_app.emit(
                        SSE_EVENT,
                        HarnessSseBatch {
                            session_id: events_id.clone(),
                            events,
                        },
                    );
                });
                let dropped = read_sse(reader, &stop, |data| tx.try_send(data).is_ok());
                drop(tx);
                let _ = drained.recv();
                let ended = stop.load(Ordering::SeqCst);
                emit_end_if_current(
                    &app,
                    &session_id,
                    &stream,
                    None,
                    (dropped > 0 && !ended).then_some(dropped),
                );
            }
            Err(error) => {
                emit_end_if_current(
                    &app,
                    &session_id,
                    &stream,
                    Some(format!("OpenCode event stream failed: {error}")),
                    None,
                );
            }
        }
    });

    Ok(())
}

#[tauri::command]
pub(crate) fn harness_sse_close(host: State<HarnessHost>, session_id: String) -> AppResult<()> {
    host.stop_sse(&session_id);
    Ok(())
}

pub(crate) fn read_http_response(response: ureq::Response) -> AppResult<HarnessHttpResponse> {
    let status = response.status();
    let body = response
        .into_string()
        .map_err(|e| format!("Failed to read OpenCode response: {e}"))?;
    Ok(HarnessHttpResponse { status, body })
}

/// Reads SSE frames until EOF, the stop flag, or a frame the caller refused.
/// `send` returns false when the intake is full; the reader then tears the
/// stream down and reports how many frames were lost. Returns that count: an
/// oversized frame counts as one, plus the frame refused at the intake.
pub(crate) fn read_sse<R: BufRead>(
    mut reader: R,
    stop: &AtomicBool,
    mut send: impl FnMut(String) -> bool,
) -> u64 {
    let mut dropped: u64 = 0;
    let mut data = String::new();
    let mut oversized = false;
    loop {
        if stop.load(Ordering::SeqCst) {
            break;
        }
        let bytes = match super::read_bounded_line(&mut reader, SSE_LINE_MAX_BYTES) {
            BoundedLine::Line(bytes) => bytes,
            BoundedLine::TooLong => {
                // The peer never terminated this line: drop the whole frame
                // and stay aligned until its blank line arrives.
                oversized = true;
                data.clear();
                continue;
            }
            // A read timeout is how close reaches an idle stream. The reader
            // stays usable, so keep waiting unless the caller stopped us.
            BoundedLine::TimedOut => continue,
            BoundedLine::Eof | BoundedLine::Failed => break,
        };
        let Ok(line) = String::from_utf8(bytes) else {
            break;
        };
        if line.starts_with(':') {
            continue;
        }
        if line.is_empty() {
            if oversized {
                dropped += 1;
                oversized = false;
            } else if !data.is_empty() && !send(std::mem::take(&mut data)) {
                dropped += 1;
                break;
            }
            data.clear();
            continue;
        }
        if let Some(rest) = line.strip_prefix("data:") {
            if oversized {
                continue;
            }
            let piece = rest.strip_prefix(' ').unwrap_or(rest);
            let extra = if data.is_empty() { 0 } else { 1 };
            if data.len() + extra + piece.len() > SSE_FRAME_MAX_BYTES {
                // Consume the rest of the frame to stay aligned, drop it whole.
                oversized = true;
                data.clear();
                continue;
            }
            if !data.is_empty() {
                data.push('\n');
            }
            data.push_str(piece);
        }
    }
    dropped
}

/// End events belong to the stream that is still registered for the session.
/// Closing or replacing a stream drops it from the host first, so a late EOF
/// or connect error from the old reader must not end the new one.
fn emit_end_if_current(
    app: &AppHandle,
    session_id: &str,
    stream: &Arc<LiveSse>,
    error: Option<String>,
    dropped: Option<u64>,
) {
    if stream.stop.load(Ordering::SeqCst) {
        return;
    }
    if app
        .try_state::<HarnessHost>()
        .is_some_and(|host| host.is_current_sse(session_id, stream))
    {
        emit_sse_end(app, session_id, error, dropped);
    }
}

pub(crate) fn emit_sse_end(
    app: &AppHandle,
    session_id: &str,
    error: Option<String>,
    dropped: Option<u64>,
) {
    let _ = app.emit(
        SSE_END_EVENT,
        HarnessSseEnd {
            session_id: session_id.to_string(),
            error,
            dropped,
        },
    );
}

#[cfg(test)]
mod http_tests {
    use super::*;

    #[test]
    fn rejects_methods_that_could_inject_the_request_line() {
        assert!(valid_http_method("GET"));
        assert!(valid_http_method("PATCH"));
        assert!(valid_http_method("X-CUSTOM"));
        assert!(!valid_http_method(""));
        assert!(!valid_http_method("GET POST"));
        assert!(!valid_http_method("GET / HTTP/1.1\r\nX: y\r\nX"));
    }

    #[test]
    fn rejects_userinfo_and_non_loopback_service_urls() {
        assert!(loopback_url("http://127.0.0.1:4096").map(|_| ()).is_ok());
        assert!(loopback_url("http://localhost:4096/api")
            .map(|_| ())
            .is_ok());
        assert!(loopback_url("http://[::1]:4096").map(|_| ()).is_ok());
        assert!(loopback_url("http://127.0.0.1:1@169.254.169.254/latest")
            .map(|_| ())
            .is_err());
        assert!(loopback_url("http://localhost.evil:4096")
            .map(|_| ())
            .is_err());
        assert!(loopback_url("https://127.0.0.1:4096").map(|_| ()).is_err());
    }

    #[test]
    fn harness_http_returns_the_redirect_instead_of_following_it() {
        use std::io::{Read, Write};
        use std::net::TcpListener;

        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut buffer = [0u8; 1024];
            let _ = stream.read(&mut buffer);
            let _ = stream.write_all(
                b"HTTP/1.1 302 Found\r\nLocation: http://127.0.0.1:1/secret\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
            );
        });

        let response = harness_http_blocking(
            &format!("http://127.0.0.1:{port}/start"),
            "GET",
            None,
            None,
            Some(5_000),
            None,
        )
        .unwrap();

        assert_eq!(response.status, 302);
        server.join().unwrap();
    }

    #[test]
    fn normalizes_service_origins_for_credential_lookup() {
        assert_eq!(
            service_origin("http://127.0.0.1:4096/api/session?directory=%2Frepo").unwrap(),
            "http://127.0.0.1:4096"
        );
        assert_eq!(
            service_origin("http://localhost:49374").unwrap(),
            "http://localhost:49374"
        );
        assert!(service_origin("not a url").is_err());
    }

    #[test]
    fn stores_service_credentials_by_origin() {
        let auth = OpenCodeServiceAuth::default();
        assert!(auth.credential("http://127.0.0.1:4096/api/info").is_err());
        auth.headers.lock().unwrap().insert(
            "http://127.0.0.1:4096".to_string(),
            basic_auth_header("secret"),
        );
        assert_eq!(
            auth.credential("http://127.0.0.1:4096/api/info").unwrap(),
            "Basic b3BlbmNvZGU6c2VjcmV0"
        );
        assert!(auth.credential("http://127.0.0.1:5000/api/info").is_err());
    }
}
