import type { BackgroundSource } from "./config";

export type ChatBackgroundPresetId =
  | "aurora"
  | "ember"
  | "forest"
  | "ocean"
  | "dusk"
  | "graphite";

type BackgroundPreset = {
  id: ChatBackgroundPresetId;
  type: "linear" | "radial" | "mesh";
  angle: number;
  stops: { at: number; color: string }[];
};

/** Built in gradients so the gallery needs no extra assets. */
export const CHAT_BACKGROUND_PRESETS: readonly BackgroundPreset[] = [
  {
    id: "aurora",
    type: "mesh",
    angle: 0,
    stops: [
      { at: 0, color: "#14243f" },
      { at: 0.5, color: "#2f7f8f" },
      { at: 1, color: "#79c7a8" },
    ],
  },
  {
    id: "ember",
    type: "linear",
    angle: 160,
    stops: [
      { at: 0, color: "#2b0f0a" },
      { at: 0.55, color: "#8f3b1f" },
      { at: 1, color: "#e6a15c" },
    ],
  },
  {
    id: "forest",
    type: "radial",
    angle: 0,
    stops: [
      { at: 0, color: "#0f2418" },
      { at: 0.55, color: "#2f5d3a" },
      { at: 1, color: "#8cbf7a" },
    ],
  },
  {
    id: "ocean",
    type: "linear",
    angle: 200,
    stops: [
      { at: 0, color: "#061a2b" },
      { at: 0.55, color: "#14506b" },
      { at: 1, color: "#4fa3b8" },
    ],
  },
  {
    id: "dusk",
    type: "mesh",
    angle: 0,
    stops: [
      { at: 0, color: "#1b1030" },
      { at: 0.5, color: "#5a2a63" },
      { at: 1, color: "#c06c84" },
    ],
  },
  {
    id: "graphite",
    type: "radial",
    angle: 0,
    stops: [
      { at: 0, color: "#08090b" },
      { at: 0.55, color: "#26292e" },
      { at: 1, color: "#5c626b" },
    ],
  },
];

const MESH_POSITIONS = [
  [18, 22],
  [82, 28],
  [50, 84],
] as const;

function stopsToCss(stops: { at: number; color: string }[]): string {
  return stops
    .map((stop) => `${stop.color} ${Math.round(stop.at * 100)}%`)
    .join(", ");
}

function gradientCss(
  type: "linear" | "radial" | "mesh",
  angle: number,
  stops: { at: number; color: string }[],
): string {
  const ordered = [...stops].sort((a, b) => a.at - b.at);
  if (type === "linear") {
    return `linear-gradient(${Math.round(angle)}deg, ${stopsToCss(ordered)})`;
  }
  if (type === "radial") {
    return `radial-gradient(circle at 50% 50%, ${stopsToCss(ordered)})`;
  }
  const layers = ordered.map((stop, index) => {
    const [x, y] = MESH_POSITIONS[index % MESH_POSITIONS.length];
    return `radial-gradient(circle at ${x}% ${y}%, ${stop.color} 0%, transparent 62%)`;
  });
  const base = ordered[0]?.color ?? "#000000";
  return `${layers.join(", ")}, linear-gradient(${base}, ${base})`;
}

export function presetSource(id: string): BackgroundSource | null {
  const preset = CHAT_BACKGROUND_PRESETS.find((entry) => entry.id === id);
  return preset
    ? {
        kind: "gradient",
        type: preset.type,
        angle: preset.angle,
        stops: preset.stops.map((stop) => ({ ...stop })),
      }
    : null;
}

/** The CSS an image or gradient source paints, or null when there is none. */
export function backgroundSourceCss(
  source: BackgroundSource | null | undefined,
): string | null {
  if (!source) return null;
  // The artwork layer paints through `background-image`, which rejects a bare color.
  if (source.kind === "color") {
    return `linear-gradient(${source.value}, ${source.value})`;
  }
  if (source.kind === "gradient") {
    return gradientCss(source.type, source.angle, source.stops);
  }
  if (source.kind === "preset") {
    const preset = presetSource(source.id);
    return preset?.kind === "gradient" ? backgroundSourceCss(preset) : null;
  }
  return null;
}
