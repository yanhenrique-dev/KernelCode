//! Shared command error.
//!
//! Commands used to return `Result<T, String>`. `AppError` keeps that wire
//! contract — it serializes to a plain string, which is what the frontend
//! already renders — while giving Rust callers one type to convert into.

use std::fmt;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AppError(String);

impl AppError {
    pub fn new(message: impl Into<String>) -> Self {
        Self(message.into())
    }
}

impl fmt::Display for AppError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(&self.0)
    }
}

impl std::error::Error for AppError {}

impl serde::Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.0)
    }
}

impl From<String> for AppError {
    fn from(message: String) -> Self {
        Self(message)
    }
}

impl From<&str> for AppError {
    fn from(message: &str) -> Self {
        Self(message.to_owned())
    }
}

impl From<std::io::Error> for AppError {
    fn from(error: std::io::Error) -> Self {
        Self(error.to_string())
    }
}

impl From<serde_json::Error> for AppError {
    fn from(error: serde_json::Error) -> Self {
        Self(error.to_string())
    }
}

impl From<rusqlite::Error> for AppError {
    fn from(error: rusqlite::Error) -> Self {
        Self(error.to_string())
    }
}

/// Command result with the shared error type.
pub type AppResult<T> = Result<T, AppError>;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_plain_string_wire_format() {
        assert_eq!(
            serde_json::to_string(&AppError::new("boom")).unwrap(),
            "\"boom\""
        );
        assert_eq!(AppError::from("boom").to_string(), "boom");
        assert_eq!(AppError::from(String::from("boom")).to_string(), "boom");
    }
}
