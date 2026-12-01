//! Linux CPU and memory readings for the usage bar.
//!
//! Every read is optional: a kernel without PSI or a missing `/proc` file
//! yields `None` so the frontend can hide the metric instead of showing a
//! wrong value.

use std::sync::Mutex;

/// CPU busy share between the last two calls, from /proc/stat deltas.
pub(super) fn linux_cpu_percent() -> Option<f64> {
    static PREVIOUS: Mutex<Option<(u64, u64)>> = Mutex::new(None);
    let (total, idle) = cpu_ticks()?;
    let mut previous = PREVIOUS.lock().unwrap_or_else(|error| error.into_inner());
    let percent = previous
        .filter(|(before_total, _)| total > *before_total)
        .map(|(before_total, before_idle)| {
            let total_delta = total - before_total;
            let idle_delta = idle.saturating_sub(before_idle).min(total_delta);
            100.0 * (total_delta - idle_delta) as f64 / total_delta as f64
        });
    *previous = Some((total, idle));
    percent
}

/// (total ticks, idle + iowait ticks) across all cores.
fn cpu_ticks() -> Option<(u64, u64)> {
    let line = std::fs::read_to_string("/proc/stat").ok()?;
    let fields: Vec<u64> = line
        .lines()
        .next()?
        .split_whitespace()
        .skip(1)
        .filter_map(|value| value.parse().ok())
        .collect();
    Some((
        fields.iter().sum(),
        fields.get(3).unwrap_or(&0) + fields.get(4).unwrap_or(&0),
    ))
}

/// Pressure domain: 1 normal, 2 warning, 4 critical.
pub(super) fn linux_memory_pressure() -> Option<u32> {
    if let Ok(psi) = std::fs::read_to_string("/proc/pressure/memory") {
        if let Some(level) = psi_level(&psi) {
            return Some(level);
        }
    }
    let meminfo = std::fs::read_to_string("/proc/meminfo").ok()?;
    meminfo_level(&meminfo)
}

/// PSI "some" avg10: under 5% stalled work is normal, 20%+ is critical.
pub(super) fn psi_level(psi: &str) -> Option<u32> {
    let line = psi.lines().find(|line| line.starts_with("some "))?;
    let avg10: f64 = line.split_whitespace().find_map(|token| {
        token
            .strip_prefix("avg10=")
            .and_then(|value| value.parse().ok())
    })?;
    Some(if avg10 < 5.0 {
        1
    } else if avg10 < 20.0 {
        2
    } else {
        4
    })
}

/// Total and available memory in bytes, from /proc/meminfo.
pub(super) fn linux_memory_bytes() -> Option<(u64, u64)> {
    let meminfo = std::fs::read_to_string("/proc/meminfo").ok()?;
    meminfo_bytes(&meminfo)
}

pub(super) fn meminfo_bytes(meminfo: &str) -> Option<(u64, u64)> {
    let value = |key: &str| {
        meminfo.lines().find_map(|line| {
            line.strip_prefix(key)
                .and_then(|rest| rest.split_whitespace().next()?.parse::<u64>().ok())
        })
    };
    let total = value("MemTotal:")?.saturating_mul(1024);
    // MemAvailable is the modern measure; MemFree keeps old kernels usable.
    let available = value("MemAvailable:")
        .or_else(|| value("MemFree:"))?
        .saturating_mul(1024);
    Some((total, available.min(total)))
}

/// Without PSI (kernel < 4.20) fall back to free-memory share.
pub(super) fn meminfo_level(meminfo: &str) -> Option<u32> {
    let (total, available) = meminfo_bytes(meminfo)?;
    let ratio = available as f64 / total.max(1) as f64;
    Some(if ratio >= 0.20 {
        1
    } else if ratio >= 0.05 {
        2
    } else {
        4
    })
}
