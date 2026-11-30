//! Subcommand surfaces and the actions each one may invoke.

use crate::control::NOTES_ACTIONS;

pub(super) const ACTIONS: [&str; 12] = [
    "list", "delegate", "get", "steer", "message", "retry", "cancel", "wait", "review", "finish",
    "respond", "answer",
];

const APP_ACTIONS: [&str; 32] = [
    "models.list",
    "sessions.list",
    "sessions.read",
    "sessions.send",
    "sessions.draft",
    "sessions.start",
    "sessions.stop",
    "sessions.archive",
    "sessions.delete",
    "worktrees.list",
    "worktrees.create",
    "folders.list",
    "folders.move",
    "notes.list",
    "notes.read",
    "notes.write",
    "artifacts.list",
    "artifacts.read",
    "artifacts.write",
    "soul.read",
    "soul.update",
    "memory.read",
    "memory.search",
    "memory.add",
    "memory.replace",
    "memory.remove",
    "habits.list",
    "habits.add",
    "habits.update",
    "habits.run",
    "habits.remove",
    "chat.card",
];

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Mode {
    Control,
    App,
    Notes,
}

impl Mode {
    pub(super) fn namespace(self) -> &'static str {
        match self {
            Self::Control => "control",
            Self::App => "app",
            Self::Notes => "notes",
        }
    }

    pub(super) fn label(self) -> &'static str {
        self.namespace()
    }

    pub(super) fn allowed(self) -> &'static [&'static str] {
        match self {
            Self::Control => &ACTIONS,
            Self::App => &APP_ACTIONS,
            Self::Notes => &NOTES_ACTIONS,
        }
    }

    pub(super) fn endpoint_env(self) -> &'static str {
        match self {
            Self::Control => "KERNELCODE_CONTROL_ENDPOINT",
            Self::App => "KERNELCODE_APP_ENDPOINT",
            Self::Notes => "KERNELCODE_NOTES_ENDPOINT",
        }
    }

    pub(super) fn token_env(self) -> &'static str {
        match self {
            Self::Control => "KERNELCODE_CONTROL_TOKEN",
            Self::App => "KERNELCODE_APP_TOKEN",
            Self::Notes => "KERNELCODE_NOTES_TOKEN",
        }
    }
}
