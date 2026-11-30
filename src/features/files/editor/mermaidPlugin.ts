import type { DiagramPlugin } from "streamdown";

type MermaidConfig = NonNullable<
  Parameters<DiagramPlugin["getMermaid"]>[0]
>;
type MermaidInstance = ReturnType<DiagramPlugin["getMermaid"]>;

/**
 * `@streamdown/mermaid` is a thin wrapper over a static `import "mermaid"`,
 * which drags mermaid's ~730 KB into the boot chunk for a fence type most
 * sessions never contain. This keeps the same `DiagramPlugin` shape but pulls
 * the engine in on first render — `render` is already async, and the caller
 * already shows a placeholder while it resolves.
 */
const BASE: MermaidConfig = {
  startOnLoad: false,
  theme: "default",
  securityLevel: "strict",
  fontFamily: "monospace",
  suppressErrorRendering: true,
};

/**
 * Diagram sources come from agent messages. Keep mermaid in its safe mode even
 * if a caller passes a different `securityLevel`: `loose` lets a fence inject
 * scripts into the rendered SVG.
 */
const secure = (config: MermaidConfig): MermaidConfig => ({
  ...config,
  securityLevel: "strict",
});

export function createLazyMermaidPlugin(
  options: { config?: MermaidConfig } = {},
): DiagramPlugin {
  let config: MermaidConfig = secure({ ...BASE, ...options.config });
  let initialized = false;
  let engine: Promise<typeof import("mermaid").default> | null = null;

  const load = () => (engine ??= import("mermaid").then((mod) => mod.default));

  const instance: MermaidInstance = {
    initialize(next: MermaidConfig) {
      config = secure({ ...BASE, ...options.config, ...next });
      // The real plugin initializes eagerly; deferring it to `render` keeps
      // mermaid off the boot path without changing what gets applied.
      initialized = false;
    },
    async render(id: string, source: string) {
      const mermaid = await load();
      if (!initialized) {
        mermaid.initialize(config as Parameters<typeof mermaid.initialize>[0]);
        initialized = true;
      }
      return mermaid.render(id, source);
    },
  };

  return {
    name: "mermaid",
    type: "diagram",
    language: "mermaid",
    getMermaid(next?: MermaidConfig) {
      if (next) instance.initialize(next);
      return instance;
    },
  };
}
