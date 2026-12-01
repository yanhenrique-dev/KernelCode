//! Cancellation registry for in-flight project searches.
//!
//! A search is keyed by root and client-provided id; starting a new search
//! with the same key flips the previous owner's token so it stops cooperatively.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

type SearchKey = (PathBuf, String);
static ACTIVE_SEARCHES: Mutex<Option<HashMap<SearchKey, Arc<AtomicBool>>>> = Mutex::new(None);

pub(super) fn begin_search(root: &Path, search_id: &str) -> Arc<AtomicBool> {
    let token = Arc::new(AtomicBool::new(false));
    if let Ok(mut active) = ACTIVE_SEARCHES.lock() {
        let searches = active.get_or_insert_with(HashMap::new);
        if let Some(previous) =
            searches.insert((root.to_path_buf(), search_id.to_string()), token.clone())
        {
            previous.store(true, Ordering::Release);
        }
    }
    token
}

pub(super) fn finish_search(root: &Path, search_id: &str, token: &Arc<AtomicBool>) {
    let Ok(mut active) = ACTIVE_SEARCHES.lock() else {
        return;
    };
    let Some(searches) = active.as_mut() else {
        return;
    };
    let key = (root.to_path_buf(), search_id.to_string());
    if searches
        .get(&key)
        .is_some_and(|current| Arc::ptr_eq(current, token))
    {
        searches.remove(&key);
    }
}

pub(super) fn cancel_search(root: &Path, search_id: &str) {
    let Ok(mut active) = ACTIVE_SEARCHES.lock() else {
        return;
    };
    let Some(searches) = active.as_mut() else {
        return;
    };
    if let Some(token) = searches.remove(&(root.to_path_buf(), search_id.to_string())) {
        token.store(true, Ordering::Release);
    }
}
