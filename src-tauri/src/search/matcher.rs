//! Literal matching, whole-word boundaries and the column reported to the UI.

use super::model::SearchOptions;

pub(super) fn find_on_line(line: &str, needle: &str, options: &SearchOptions) -> Option<u32> {
    let haystack = if options.case_sensitive {
        line.to_string()
    } else {
        line.to_lowercase()
    };
    let mut start = 0;
    while let Some(index) = haystack.get(start..).and_then(|rest| rest.find(needle)) {
        let column = start + index;
        if options.whole_word && !is_word_boundary(line, column, needle.len()) {
            // `column + 1` can land inside a multi-byte character (and
            // lowercasing can change byte lengths), which would panic on the
            // next slice. Advance by one whole character instead.
            start = column + haystack[column..].chars().next().map_or(1, char::len_utf8);
            continue;
        }
        return Some((column + 1) as u32);
    }
    None
}

fn is_word_boundary(line: &str, start: usize, len: usize) -> bool {
    // Lowercasing can change byte length (İ -> i + combining dot), so the
    // offset found in the lowercased haystack may not be a char boundary in
    // the original line. Treat such a match as non-boundary instead of
    // panicking while slicing.
    // Not a char boundary (possible after lowercasing changed the byte
    // length) is a failed match; the start of the line is a real boundary.
    let before = match line.get(..start) {
        Some(prefix) => prefix.chars().next_back(),
        None => return false,
    };
    let after = match start.checked_add(len) {
        Some(end) if end == line.len() => None,
        Some(end) => match line.get(end..).and_then(|value| value.chars().next()) {
            Some(ch) => Some(ch),
            None => return false,
        },
        None => return false,
    };
    let word = |ch: char| ch.is_alphanumeric() || ch == '_';
    !before.is_some_and(word) && !after.is_some_and(word)
}

pub(super) fn match_column(
    line: &str,
    query: &str,
    case_sensitive: bool,
    whole_word: bool,
    regex: bool,
) -> u32 {
    if regex {
        return 1;
    }
    let needle = if case_sensitive {
        query.to_string()
    } else {
        query.to_lowercase()
    };
    find_on_line(
        line,
        &needle,
        &SearchOptions {
            cwd: String::new(),
            query: query.to_string(),
            case_sensitive,
            whole_word,
            regex: false,
            include: None,
            exclude: None,
            search_id: String::new(),
        },
    )
    .unwrap_or(1)
}
