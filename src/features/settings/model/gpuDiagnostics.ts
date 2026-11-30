/**
 * What the WebKit webview is actually rendering with, plus a short frame
 * benchmark. The renderer string is best effort: WebKit may hide it, and the
 * settings card must say so rather than invent a GPU name.
 */

export type GpuProbe = {
  webgl: boolean;
  vendor: string | null;
  renderer: string | null;
  software: boolean;
};

export type FrameSummary = {
  /** Median frames per second over the benchmark. */
  fps: number;
  /** 95th percentile frame interval, in milliseconds. */
  p95Ms: number;
  /** Frames slower than 1.6x the median. */
  slowFrames: number;
  frames: number;
};

const SOFTWARE_RENDERER =
  /llvmpipe|softpipe|swiftshader|software rasterizer|software renderer/i;

/** A frame interval above this is slower than ~30 fps and warrants a preset. */
const SLOW_P95_MS = 32;

/** WebKitGTK puts its own version in the webview user agent. */
export function webkitGtkVersion(userAgent: string): string | null {
  return /WebKitGTK\/([\d.]+)/i.exec(userAgent ?? "")?.[1] ?? null;
}

/** 2.54 changed the compositor: the old DMA-BUF advice no longer applies. */
export function isWebKit254(version: string | null): boolean {
  if (!version) return false;
  const [major, minor] = version.split(".").map(Number);
  return (
    Number.isFinite(major) &&
    Number.isFinite(minor) &&
    (major > 2 || (major === 2 && minor >= 54))
  );
}

export function suggestCompatibilityPreset(
  probe: GpuProbe,
  summary: FrameSummary | null,
): boolean {
  return probe.software || (summary !== null && summary.p95Ms >= SLOW_P95_MS);
}

function isSoftwareRenderer(
  renderer: string | null | undefined,
): boolean {
  return !!renderer && SOFTWARE_RENDERER.test(renderer);
}

export function probeGpuRenderer(): GpuProbe {
  const empty: GpuProbe = {
    webgl: false,
    vendor: null,
    renderer: null,
    software: false,
  };
  if (typeof document === "undefined") return empty;

  let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const context =
      canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    if (!context) return empty;
    gl = context;
    const debug = gl.getExtension("WEBGL_debug_renderer_info");
    const read = (parameter: number) => {
      const value = gl?.getParameter(parameter);
      return typeof value === "string" && value.trim() ? value.trim() : null;
    };
    const vendor = debug
      ? read(debug.UNMASKED_VENDOR_WEBGL)
      : read(gl.VENDOR);
    const renderer = debug
      ? read(debug.UNMASKED_RENDERER_WEBGL)
      : read(gl.RENDERER);
    return {
      webgl: true,
      vendor,
      renderer,
      software: isSoftwareRenderer(renderer),
    };
  } catch {
    return empty;
  } finally {
    try {
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      /* the context may already be gone */
    }
  }
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Summarize rAF timestamps. Null until there are enough frames to mean it. */
function summarizeFrameTimes(
  times: readonly number[],
): FrameSummary | null {
  if (times.length < 4) return null;
  const gaps: number[] = [];
  for (let index = 1; index < times.length; index++) {
    const gap = times[index] - times[index - 1];
    if (gap > 0) gaps.push(gap);
  }
  if (gaps.length < 3) return null;
  const sorted = [...gaps].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const p95Index = Math.min(
    sorted.length - 1,
    Math.ceil(sorted.length * 0.95) - 1,
  );
  const p95 = sorted[p95Index];
  return {
    fps: round(1000 / median),
    p95Ms: round(p95),
    slowFrames: gaps.filter((gap) => gap > median * 1.6).length,
    frames: gaps.length,
  };
}

/**
 * Measure real presentation gaps until `frames` intervals are collected.
 * Resolves null when the window is hidden or the webview never produced
 * enough frames.
 */
export function measureFrameRate(frames = 120): Promise<FrameSummary | null> {
  return new Promise((resolve) => {
    if (
      typeof requestAnimationFrame !== "function" ||
      (typeof document !== "undefined" && document.hidden)
    ) {
      resolve(null);
      return;
    }
    const times: number[] = [];
    const startedAt = performance.now();
    let frame = 0;
    let timeout = 0;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      resolve(summarizeFrameTimes(times));
    };
    // An occluded webview pauses rAF; do not leave the button spinning.
    timeout = window.setTimeout(finish, 4_500);
    const tick = (now: number) => {
      times.push(now);
      // One extra timestamp supplies the last interval.
      if (times.length > frames || now - startedAt > 4_000) {
        finish();
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  });
}
