import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PlanPreview } from "./PlanPreview";

const TEXT = "# Refactor the commands panel\n\nExtract the list and add a footer chip.";

describe("PlanPreview revision actions", () => {
  it("offers Request changes beside Build", () => {
    const markup = renderToStaticMarkup(
      <PlanPreview text={TEXT} onAdjust={vi.fn()} onBuild={vi.fn()} />,
    );

    expect(markup).toContain("Request changes");
    expect(markup).toContain(">Build<");
    expect(markup).not.toContain("Superseded by a newer plan");
  });

  it("mutes a superseded revision and drops both actions", () => {
    const markup = renderToStaticMarkup(
      <PlanPreview
        text={TEXT}
        superseded
        onAdjust={vi.fn()}
        onBuild={vi.fn()}
      />,
    );

    expect(markup).toContain("Superseded by a newer plan");
    expect(markup).not.toContain("Request changes");
    expect(markup).toContain("disabled");
  });
});
