use super::{mpsc, BufRead, Duration, ErrorKind, Instant};

/// Short enough that `harness_sse_close` reaches an idle reader; the reader is
/// reusable after a timeout, so open streams keep working.
pub(crate) const SSE_READ_TIMEOUT: Duration = Duration::from_secs(5);
/// Each `emit` is a JS eval in every window, and a streaming agent prints a
/// line per token. Coalesce to about one hop per frame, like `pty-data`.
pub(crate) const OUTPUT_COALESCE: Duration = Duration::from_millis(16);
/// A huge tool result shouldn't hold back the lines queued behind it.
pub(crate) const OUTPUT_BATCH_BYTES: usize = 1 << 20;
/// How long an exit waits for its last output. A grandchild that inherited
/// stdout can hold the pipe open after the agent itself has gone.
pub(crate) const OUTPUT_DRAIN_WAIT: Duration = Duration::from_millis(500);
/// An event stream hands its work to this many queued frames at most. Past the
/// cap the reader tears the stream down so the supervisor can reconnect into a
/// fresh consumer instead of buffering an unbounded backlog.
pub(crate) const SSE_QUEUE_CAP: usize = 4096;
/// One SSE frame this size (its accumulated `data` payload) is dropped whole.
pub(crate) const SSE_FRAME_MAX_BYTES: usize = 1 << 20;

pub(crate) fn run_output_batcher<F>(
    rx: mpsc::Receiver<String>,
    done_tx: mpsc::Sender<()>,
    mut emit: F,
) where
    F: FnMut(Vec<String>) + Send,
{
    let mut last_emit: Option<Instant> = None;
    while let Ok(first) = rx.recv() {
        let mut bytes = first.len();
        let mut batch = vec![first];
        if let Some(deadline) = last_emit.map(|at| at + OUTPUT_COALESCE) {
            while bytes < OUTPUT_BATCH_BYTES {
                let Some(wait) = deadline.checked_duration_since(Instant::now()) else {
                    break;
                };
                match rx.recv_timeout(wait) {
                    Ok(item) => {
                        bytes += item.len();
                        batch.push(item);
                    }
                    Err(_) => break,
                }
            }
        }
        while bytes < OUTPUT_BATCH_BYTES {
            let Ok(item) = rx.try_recv() else { break };
            bytes += item.len();
            batch.push(item);
        }
        emit(batch);
        last_emit = Some(Instant::now());
    }
    let _ = done_tx.send(());
}

/// Result of a single bounded line read. `TooLong` means the whole physical
/// line, including its newline, was drained and discarded; the caller decides
/// whether to drop the frame it belongs to.
pub(crate) enum BoundedLine {
    Line(Vec<u8>),
    TooLong,
    Eof,
    /// The reader timed out with no further bytes available.
    TimedOut,
    Failed,
}

fn strip_line_eol(mut line: Vec<u8>) -> Vec<u8> {
    // Same EOL handling as `BufRead::lines()`, including a trailing bare CR.
    if line.last() == Some(&b'\n') {
        line.pop();
    }
    if line.last() == Some(&b'\r') {
        line.pop();
    }
    line
}

/// Plain-text replacement for a line the bounded reader discarded. It is
/// deliberately not JSON: a protocol parser rejects or logs it instead of
/// acting on a truncated payload that a lax parser might still accept.
pub(crate) fn oversized_line_marker(stream: &str, max: usize) -> String {
    format!("[kernelcode] dropped a harness {stream} line at or over the {max}-byte limit")
}

/// Pumps `reader` until EOF, a read failure, a read timeout, or `emit` returns
/// false. `read_bounded_line` drains an overlong line and reports `TooLong`
/// without retaining it, so this pump never holds more than `max` bytes of a
/// line; such a line is replaced by `oversized_marker`. A pipe used by the
/// supervisor does not time out, so `TimedOut` ends the pump just as the old
/// `lines()` loop stopped on the first read error.
pub(crate) fn pump_lines<R: BufRead>(
    mut reader: R,
    max: usize,
    oversized_marker: &str,
    mut emit: impl FnMut(String) -> bool,
) {
    loop {
        match read_bounded_line(&mut reader, max) {
            BoundedLine::Line(bytes) => {
                if !emit(String::from_utf8_lossy(&bytes).into_owned()) {
                    break;
                }
            }
            BoundedLine::TooLong => {
                if !emit(oversized_marker.to_string()) {
                    break;
                }
            }
            BoundedLine::Eof | BoundedLine::Failed | BoundedLine::TimedOut => break,
        }
    }
}

/// `BufRead::lines()` allocates the entire line before returning, so a peer
/// that never sends `\n` can grow a `String` without bound. Read at most `max`
/// bytes into memory and drain the rest of an oversized line in place.
pub(crate) fn read_bounded_line<R: BufRead>(reader: &mut R, max: usize) -> BoundedLine {
    let mut line = Vec::new();
    let mut overlong = false;
    loop {
        let buf = match reader.fill_buf() {
            Ok(buf) => buf,
            // `BufRead::lines()` retries EINTR. Keep that behavior here: a
            // signal must not tear down an otherwise healthy harness stream.
            Err(error) if error.kind() == ErrorKind::Interrupted => continue,
            // The old `lines()` path dropped a partially read line on the same
            // errors; keep that behavior so an idle stream stays usable.
            Err(error) if matches!(error.kind(), ErrorKind::TimedOut | ErrorKind::WouldBlock) => {
                return BoundedLine::TimedOut
            }
            Err(_) => return BoundedLine::Failed,
        };
        if buf.is_empty() {
            return if overlong {
                BoundedLine::TooLong
            } else if line.is_empty() {
                BoundedLine::Eof
            } else {
                BoundedLine::Line(strip_line_eol(line))
            };
        }
        if let Some(pos) = buf.iter().position(|byte| *byte == b'\n') {
            let take = pos + 1;
            let space = max.saturating_sub(line.len());
            line.extend_from_slice(&buf[..take.min(space)]);
            reader.consume(take);
            return if overlong || take > space {
                BoundedLine::TooLong
            } else {
                BoundedLine::Line(strip_line_eol(line))
            };
        }
        let space = max.saturating_sub(line.len());
        if space == 0 {
            overlong = true;
            let buffered = buf.len();
            reader.consume(buffered);
        } else {
            let take = space.min(buf.len());
            line.extend_from_slice(&buf[..take]);
            reader.consume(take);
        }
    }
}
