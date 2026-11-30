/**
 * Elapsed wall-clock text shared by the transcript, live agents, tasks and
 * habits: `38s`, `1m 12s`, `1h 13m`. Seconds are dropped once the span reaches
 * an hour, so a long turn never reads as "73m 8s".
 */
export function formatElapsed(ms: number): string {
  // A timestamp that never arrived must not render as "NaNs"/"Infinityh".
  const totalSec = Number.isFinite(ms) ? Math.max(1, Math.round(ms / 1000)) : 1;
  if (totalSec < 60) return `${totalSec}s`;
  const minutes = Math.floor(totalSec / 60);
  if (minutes < 60) {
    const seconds = totalSec % 60;
    return seconds ? `${minutes}m ${seconds}s` : `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}
