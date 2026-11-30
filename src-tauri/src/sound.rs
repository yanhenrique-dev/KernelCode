//! Native interface cues.
//!
//! Web Audio in WebKitGTK needs the host's GStreamer `autoaudiosink` and a user
//! gesture to resume the shared `AudioContext`; the AppImage repack runs against
//! the host WebKitGTK, so interface sounds could stay silent on minimal
//! installs. Play the Foley-rendered WAVs through CPAL instead, which talks to
//! ALSA/PipeWire directly and has no browser autoplay policy.

use std::io::Cursor;
use std::sync::mpsc::{self, Sender};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use rodio::{Decoder, DeviceSinkBuilder, Source};
use serde::Deserialize;

use crate::error::{AppError, AppResult};

const SUCCESS: &[u8] = include_bytes!("../assets/sounds/success.wav");
const PING: &[u8] = include_bytes!("../assets/sounds/ping.wav");
const CHIME: &[u8] = include_bytes!("../assets/sounds/chime.wav");
const BUBBLE: &[u8] = include_bytes!("../assets/sounds/bubble.wav");
const SWITCH: &[u8] = include_bytes!("../assets/sounds/switch.wav");
const TAP: &[u8] = include_bytes!("../assets/sounds/tap.wav");

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Cue {
    TurnFinished,
    InputRequested,
    InboxUnseen,
    LinkedActivity,
    UpdateAvailable,
    Switch,
    Copy,
}

impl Cue {
    fn wav(self) -> &'static [u8] {
        match self {
            Cue::TurnFinished => SUCCESS,
            Cue::InputRequested => PING,
            Cue::InboxUnseen | Cue::UpdateAvailable => CHIME,
            Cue::LinkedActivity => BUBBLE,
            Cue::Switch => SWITCH,
            Cue::Copy => TAP,
        }
    }
}

#[derive(Clone, Debug)]
struct AudioRequest {
    cue: Cue,
    volume: f32,
}

/// The only part of the audio worker that needs a real device. Tests replace
/// it with a recorder that can fail to open.
trait AudioOutput: Send {
    fn play(&mut self, request: AudioRequest) -> Result<(), String>;
}

type AudioFactory = Arc<dyn Fn() -> Result<Box<dyn AudioOutput>, String> + Send + Sync>;

struct RodioOutput(rodio::MixerDeviceSink);

impl AudioOutput for RodioOutput {
    fn play(&mut self, request: AudioRequest) -> Result<(), String> {
        let source = Decoder::new(Cursor::new(request.cue.wav()))
            .map_err(|error| format!("could not decode {:?}: {error}", request.cue))?;
        self.0.mixer().add(source.amplify(request.volume));
        Ok(())
    }
}

fn open_default_output() -> Result<Box<dyn AudioOutput>, String> {
    let mut sink = DeviceSinkBuilder::open_default_sink().map_err(|error| error.to_string())?;
    sink.log_on_drop(false);
    Ok(Box::new(RodioOutput(sink)))
}

/// Sender cache. A dead worker is replaced on the next cue instead of leaving
/// every later cue silent.
static AUDIO: Mutex<Option<Arc<Sender<AudioRequest>>>> = Mutex::new(None);

/// Opens the device before publishing a sender, so a failed sink never leaves
/// a live-looking service that silently drops requests.
fn spawn_audio(factory: AudioFactory) -> Option<Arc<Sender<AudioRequest>>> {
    let (sender, receiver) = mpsc::channel();
    let (ready_tx, ready_rx) = mpsc::channel();
    let worker = thread::Builder::new()
        .name("kernelcode-audio".into())
        .spawn(move || {
            let mut output = match factory() {
                Ok(output) => {
                    let _ = ready_tx.send(Ok(()));
                    output
                }
                Err(error) => {
                    let _ = ready_tx.send(Err(error.clone()));
                    eprintln!("kernelcode audio: could not open the default output: {error}");
                    return;
                }
            };
            for request in receiver {
                if let Err(error) = output.play(request) {
                    eprintln!("kernelcode audio: {error}");
                }
            }
        })
        .ok()?;
    match ready_rx.recv_timeout(Duration::from_secs(2)) {
        Ok(Ok(())) => Some(Arc::new(sender)),
        Ok(Err(_)) => {
            let _ = worker.join();
            None
        }
        Err(_) => None,
    }
}

fn audio_unavailable() -> AppError {
    AppError::new("audio output unavailable")
}

/// Shared implementation of the `play_cue` command. A failed send discards the
/// stale sender and respawns once before reporting the failure.
fn play_with(
    state: &Mutex<Option<Arc<Sender<AudioRequest>>>>,
    cue: Cue,
    volume: f32,
    factory: AudioFactory,
) -> AppResult<()> {
    let request = AudioRequest {
        cue,
        volume: clamp_volume(volume),
    };
    for attempt in 0..2 {
        let sender = {
            let mut guard = state.lock().unwrap_or_else(|error| error.into_inner());
            if guard.is_none() {
                *guard = spawn_audio(Arc::clone(&factory));
            }
            guard.clone()
        };
        let Some(sender) = sender else {
            return Err(audio_unavailable());
        };
        if sender.send(request.clone()).is_ok() {
            return Ok(());
        }
        let mut guard = state.lock().unwrap_or_else(|error| error.into_inner());
        if guard
            .as_ref()
            .is_some_and(|current| Arc::ptr_eq(current, &sender))
        {
            *guard = None;
        }
        drop(guard);
        if attempt == 1 {
            return Err(audio_unavailable());
        }
    }
    Err(audio_unavailable())
}

fn clamp_volume(volume: f32) -> f32 {
    if volume.is_finite() {
        volume.clamp(0.0, 1.0)
    } else {
        0.4
    }
}

/// Plays one of the interface cues through the host audio device.
#[tauri::command]
pub fn play_cue(cue: Cue, volume: f32) -> AppResult<()> {
    play_with(&AUDIO, cue, volume, Arc::new(open_default_output))
}

#[cfg(test)]
mod tests {
    use super::*;

    const CUES: [Cue; 7] = [
        Cue::TurnFinished,
        Cue::InputRequested,
        Cue::InboxUnseen,
        Cue::LinkedActivity,
        Cue::UpdateAvailable,
        Cue::Switch,
        Cue::Copy,
    ];

    #[test]
    fn every_cue_ships_a_decodable_wav() {
        for cue in CUES {
            let bytes = cue.wav();
            assert!(bytes.starts_with(b"RIFF"), "{cue:?} is not a WAV");
            let source = Decoder::new(Cursor::new(bytes))
                .unwrap_or_else(|error| panic!("{cue:?} does not decode: {error}"));
            assert!(source.count() > 0, "{cue:?} decoded to silence");
        }
    }

    #[test]
    fn cue_names_match_the_frontend() {
        let cue: Cue = serde_json::from_str("\"turnFinished\"").unwrap();
        assert!(matches!(cue, Cue::TurnFinished));
        let cue: Cue = serde_json::from_str("\"inboxUnseen\"").unwrap();
        assert!(matches!(cue, Cue::InboxUnseen));
        assert!(serde_json::from_str::<Cue>("\"turn_finished\"").is_err());
    }

    #[test]
    fn volume_is_clamped() {
        assert_eq!(clamp_volume(-1.0), 0.0);
        assert_eq!(clamp_volume(2.0), 1.0);
        assert_eq!(clamp_volume(f32::NAN), 0.4);
    }

    struct RecordingOutput {
        requests: Arc<Mutex<Vec<AudioRequest>>>,
        played: mpsc::Sender<()>,
    }

    impl AudioOutput for RecordingOutput {
        fn play(&mut self, request: AudioRequest) -> Result<(), String> {
            self.requests.lock().unwrap().push(request);
            let _ = self.played.send(());
            Ok(())
        }
    }

    fn recording_factory(
        open_ok: Arc<Mutex<bool>>,
        requests: Arc<Mutex<Vec<AudioRequest>>>,
        played: mpsc::Sender<()>,
    ) -> AudioFactory {
        Arc::new(move || {
            if !*open_ok.lock().unwrap() {
                return Err("no output device".to_string());
            }
            Ok(Box::new(RecordingOutput {
                requests: Arc::clone(&requests),
                played: played.clone(),
            }))
        })
    }

    fn disconnected_sender() -> Arc<Sender<AudioRequest>> {
        let (sender, receiver) = mpsc::channel();
        drop(receiver);
        Arc::new(sender)
    }

    #[test]
    fn a_failed_sink_does_not_poison_later_cues() {
        let state = Mutex::new(None);
        let requests = Arc::new(Mutex::new(Vec::new()));
        let (played_tx, played_rx) = mpsc::channel();
        let open_ok = Arc::new(Mutex::new(false));
        let factory = recording_factory(
            Arc::clone(&open_ok),
            Arc::clone(&requests),
            played_tx.clone(),
        );

        assert!(play_with(&state, Cue::Copy, 0.5, Arc::clone(&factory)).is_err());
        assert!(requests.lock().unwrap().is_empty());

        *open_ok.lock().unwrap() = true;
        assert!(play_with(&state, Cue::Copy, 2.0, factory).is_ok());
        played_rx
            .recv_timeout(Duration::from_secs(5))
            .expect("recovered sink played the cue");
        let recorded = requests.lock().unwrap();
        assert_eq!(recorded.len(), 1, "the next cue reaches the recovered sink");
        assert_eq!(recorded[0].volume, 1.0, "clamp is unchanged");
    }

    #[test]
    fn a_dead_worker_is_respawned_and_the_cue_retried() {
        let requests = Arc::new(Mutex::new(Vec::new()));
        let (played_tx, played_rx) = mpsc::channel();
        let factory = recording_factory(
            Arc::new(Mutex::new(true)),
            Arc::clone(&requests),
            played_tx.clone(),
        );
        let state = Mutex::new(None);

        assert!(play_with(&state, Cue::Switch, 0.5, Arc::clone(&factory)).is_ok());
        played_rx
            .recv_timeout(Duration::from_secs(5))
            .expect("first cue played");
        *state.lock().unwrap() = Some(disconnected_sender());
        assert!(play_with(&state, Cue::Copy, 0.5, factory).is_ok());
        played_rx
            .recv_timeout(Duration::from_secs(5))
            .expect("retried cue played");

        let recorded = requests.lock().unwrap();
        assert_eq!(recorded.len(), 2, "first cue plus one retry");
        assert_eq!(
            recorded
                .iter()
                .filter(|request| matches!(request.cue, Cue::Switch))
                .count(),
            1
        );
        assert_eq!(
            recorded
                .iter()
                .filter(|request| matches!(request.cue, Cue::Copy))
                .count(),
            1
        );
    }

    #[test]
    fn a_failed_respawn_reports_an_error() {
        let requests = Arc::new(Mutex::new(Vec::new()));
        let (played_tx, _) = mpsc::channel();
        let factory = recording_factory(
            Arc::new(Mutex::new(false)),
            Arc::clone(&requests),
            played_tx,
        );
        let state = Mutex::new(Some(disconnected_sender()));

        let error = play_with(&state, Cue::Copy, 0.5, factory).unwrap_err();
        assert_eq!(error.to_string(), "audio output unavailable");
        assert!(requests.lock().unwrap().is_empty());
    }
}
