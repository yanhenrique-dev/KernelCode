use super::*;
use std::io::{Cursor, Read};

type Batches = Arc<Mutex<Vec<Vec<String>>>>;

fn collect() -> (mpsc::SyncSender<String>, mpsc::Receiver<()>, Batches) {
    let batches = Arc::new(Mutex::new(Vec::new()));
    let sink = batches.clone();
    let (tx, drained) = spawn_output_batcher(move |batch| sink.lock().unwrap().push(batch));
    (tx, drained, batches)
}

#[test]
fn an_idle_stream_sends_its_first_line_at_once() {
    let (tx, _drained, batches) = collect();
    tx.send("first".into()).unwrap();
    let deadline = Instant::now() + Duration::from_secs(5);
    while batches.lock().unwrap().is_empty() && Instant::now() < deadline {
        thread::sleep(Duration::from_millis(1));
    }
    assert_eq!(*batches.lock().unwrap(), vec![vec!["first".to_string()]]);
}

#[test]
fn a_burst_shares_one_event_and_drains_before_done() {
    let (tx, drained, batches) = collect();
    tx.send("lead".into()).unwrap();
    while batches.lock().unwrap().is_empty() {
        thread::sleep(Duration::from_millis(1));
    }
    for i in 0..100 {
        tx.send(format!("line {i}")).unwrap();
    }
    drop(tx);
    drained.recv_timeout(Duration::from_secs(5)).unwrap();
    let batches = batches.lock().unwrap();
    assert!(batches.len() <= 3, "{} batches", batches.len());
    let lines: Vec<String> = batches.iter().flatten().cloned().collect();
    let expected: Vec<String> = std::iter::once("lead".to_string())
        .chain((0..100).map(|i| format!("line {i}")))
        .collect();
    assert_eq!(lines, expected);
}

#[test]
fn a_large_line_closes_its_batch() {
    let (tx, drained, batches) = collect();
    tx.send("x".repeat(OUTPUT_BATCH_BYTES)).unwrap();
    tx.send("after".into()).unwrap();
    drop(tx);
    drained.recv_timeout(Duration::from_secs(5)).unwrap();
    let batches = batches.lock().unwrap();
    assert_eq!(batches.len(), 2);
    assert_eq!(batches[1], vec!["after".to_string()]);
}

struct TimeoutThenData {
    timed_out: bool,
    data: &'static [u8],
    pos: usize,
}

impl std::io::Read for TimeoutThenData {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        if !self.timed_out {
            self.timed_out = true;
            return Err(std::io::Error::new(
                std::io::ErrorKind::TimedOut,
                "idle stream",
            ));
        }
        let rest = &self.data[self.pos..];
        if rest.is_empty() {
            return Ok(0);
        }
        let size = rest.len().min(buf.len());
        buf[..size].copy_from_slice(&rest[..size]);
        self.pos += size;
        Ok(size)
    }
}

struct AlwaysTimeout;

impl std::io::Read for AlwaysTimeout {
    fn read(&mut self, _buf: &mut [u8]) -> std::io::Result<usize> {
        Err(std::io::Error::new(
            std::io::ErrorKind::TimedOut,
            "idle stream",
        ))
    }
}

#[test]
fn sse_reader_keeps_waiting_after_a_read_timeout() {
    let mut events = Vec::new();
    let dropped = read_sse(
        BufReader::new(TimeoutThenData {
            timed_out: false,
            data: b"data: after-timeout\n\n",
            pos: 0,
        }),
        &AtomicBool::new(false),
        |data| {
            events.push(data);
            true
        },
    );
    assert_eq!(events, vec!["after-timeout".to_string()]);
    assert_eq!(dropped, 0);
}

#[test]
fn sse_reader_returns_when_stop_is_set_during_a_timeout() {
    let stop = Arc::new(AtomicBool::new(false));
    let stopper = Arc::clone(&stop);
    let worker = std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(50));
        stopper.store(true, Ordering::SeqCst);
    });
    let dropped = read_sse(BufReader::new(AlwaysTimeout), &stop, |_| true);
    worker.join().unwrap();
    assert_eq!(dropped, 0);
}

#[test]
fn sse_events_split_on_blank_lines() {
    let stream = ": ping\ndata: one\n\ndata: two\ndata: lines\n\n";
    let mut events = Vec::new();
    let dropped = read_sse(stream.as_bytes(), &AtomicBool::new(false), |data| {
        events.push(data);
        true
    });
    assert_eq!(events, vec!["one".to_string(), "two\nlines".to_string()]);
    assert_eq!(dropped, 0);
}

#[test]
fn sse_reader_ignores_heartbeat_comments() {
    let stream = ": ping\n: keep-alive\n\n: ping\n\n";
    let mut events = Vec::new();
    let dropped = read_sse(stream.as_bytes(), &AtomicBool::new(false), |data| {
        events.push(data);
        true
    });
    assert!(events.is_empty());
    assert_eq!(dropped, 0);
}

#[test]
fn sse_reader_drops_an_oversized_frame_and_keeps_alignment() {
    let huge = "x".repeat(SSE_FRAME_MAX_BYTES + 16);
    let stream = format!("data: {huge}\n\ndata: after\n\n");
    let mut events = Vec::new();
    let dropped = read_sse(stream.as_bytes(), &AtomicBool::new(false), |data| {
        events.push(data);
        true
    });
    assert_eq!(dropped, 1);
    assert_eq!(events, vec!["after".to_string()]);
}

#[test]
fn sse_reader_drops_a_line_longer_than_the_line_cap() {
    let cap = SSE_FRAME_MAX_BYTES + 64;
    let huge = "x".repeat(cap + 16);
    let stream = format!("data: {huge}\n\ndata: after\n\n");
    let mut events = Vec::new();
    let dropped = read_sse(stream.as_bytes(), &AtomicBool::new(false), |data| {
        events.push(data);
        true
    });
    assert_eq!(dropped, 1);
    assert_eq!(events, vec!["after".to_string()]);
}

#[test]
fn sse_reader_stops_when_the_intake_refuses_a_frame() {
    let stream = "data: one\n\ndata: two\n\ndata: three\n\n";
    let mut events = Vec::new();
    let dropped = read_sse(stream.as_bytes(), &AtomicBool::new(false), |data| {
        events.push(data);
        // The queue is full: the reader must tear the stream down.
        events.len() < 2
    });
    assert_eq!(events, vec!["one".to_string(), "two".to_string()]);
    assert_eq!(dropped, 1);
}

#[test]
fn sse_batcher_refuses_frames_past_its_cap() {
    let (gate_tx, gate_rx) = mpsc::channel::<()>();
    let (tx, drained) = spawn_sse_batcher(move |_batch| {
        // Hold the consumer so the bounded queue fills up.
        let _ = gate_rx.recv();
    });
    assert!(tx.try_send("first".to_string()).is_ok());
    // Let the batcher reach the blocked emit.
    std::thread::sleep(Duration::from_millis(50));
    let mut refused = 0;
    for index in 0..(SSE_QUEUE_CAP + 64) {
        if tx.try_send(format!("frame-{index}")).is_err() {
            refused += 1;
            break;
        }
    }
    assert_eq!(refused, 1);
    let _ = gate_tx.send(());
    drop(tx);
    let _ = drained.recv_timeout(Duration::from_secs(5));
}

/// The pump is tested with a 1 KiB cap so the oversized cases stay instant.
const TEST_LINE_MAX: usize = 1024;

fn collect_pumped<R: BufRead>(reader: R, marker: &str) -> Vec<String> {
    let mut lines = Vec::new();
    pump_lines(reader, TEST_LINE_MAX, marker, |line| {
        lines.push(line);
        true
    });
    lines
}

#[test]
fn pump_caps_an_unterminated_line_and_emits_one_marker() {
    let marker = oversized_line_marker("stdout", TEST_LINE_MAX);
    let input = vec![b'x'; 2 * 1024 * 1024];
    let lines = collect_pumped(Cursor::new(input), &marker);
    assert_eq!(lines, vec![marker.clone()]);
    // A marker must never look like a protocol payload to a JSON parser.
    assert!(serde_json::from_str::<serde_json::Value>(&lines[0]).is_err());
    let emitted_bytes: usize = lines.iter().map(String::len).sum();
    assert!(
        emitted_bytes <= TEST_LINE_MAX + marker.len(),
        "pump emitted {emitted_bytes} bytes past a {TEST_LINE_MAX}-byte cap"
    );
}

#[test]
fn pump_keeps_a_normal_line_intact_and_stops_at_eof() {
    let marker = oversized_line_marker("stdout", TEST_LINE_MAX);
    let lines = collect_pumped(Cursor::new(b"first\nsecond\r\nlast".as_slice()), &marker);
    assert_eq!(
        lines,
        vec![
            "first".to_string(),
            "second".to_string(),
            "last".to_string()
        ]
    );
}

#[test]
fn pump_replaces_an_overlong_line_without_losing_the_next_one() {
    let marker = oversized_line_marker("stderr", TEST_LINE_MAX);
    let overlong = "x".repeat(TEST_LINE_MAX * 4);
    let input = format!("before\n{overlong}\nafter\n");
    let lines = collect_pumped(Cursor::new(input.into_bytes()), &marker);
    assert_eq!(
        lines,
        vec!["before".to_string(), marker.clone(), "after".to_string()]
    );
}

#[test]
fn pump_stops_when_the_consumer_refuses_a_line() {
    let marker = oversized_line_marker("stdout", TEST_LINE_MAX);
    let mut seen = Vec::new();
    pump_lines(
        Cursor::new(b"one\ntwo\n".as_slice()),
        TEST_LINE_MAX,
        &marker,
        |line| {
            seen.push(line);
            false
        },
    );
    assert_eq!(seen, vec!["one".to_string()]);
}

#[test]
fn pump_stops_on_a_read_timeout_instead_of_retrying() {
    let marker = oversized_line_marker("stdout", TEST_LINE_MAX);
    let lines = collect_pumped(
        BufReader::new(TimeoutThenData {
            timed_out: false,
            data: b"after-timeout\n",
            pos: 0,
        }),
        &marker,
    );
    assert!(lines.is_empty());
}

struct ReadFails;

impl Read for ReadFails {
    fn read(&mut self, _buf: &mut [u8]) -> std::io::Result<usize> {
        Err(std::io::Error::other("read failed"))
    }
}

#[test]
fn pump_stops_on_a_read_failure() {
    let marker = oversized_line_marker("stderr", TEST_LINE_MAX);
    let lines = collect_pumped(BufReader::new(ReadFails), &marker);
    assert!(lines.is_empty());
}
