import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TaskListPreview } from "./TaskListPreview";

const items = [
  { id: "a", text: "Audit the repo", status: "completed" as const },
  { id: "b", text: "Rewrite the docs", status: "pending" as const },
];

describe("TaskListPreview turn end", () => {
  it("reports the pending items when the turn ended", () => {
    const markup = renderToStaticMarkup(
      <TaskListPreview items={items} interrupted onContinue={vi.fn()} />,
    );

    expect(markup).toContain("Turn ended · 1 pending");
    expect(markup).toContain("Continue tasks");
  });

  it("stays quiet while the turn runs or nothing is pending", () => {
    const running = renderToStaticMarkup(
      <TaskListPreview items={items} onContinue={vi.fn()} />,
    );
    const done = renderToStaticMarkup(
      <TaskListPreview
        items={[items[0]!]}
        interrupted
        onContinue={vi.fn()}
      />,
    );

    expect(running).not.toContain("Turn ended");
    expect(done).not.toContain("Turn ended");
  });

  it("stops spinning an in-progress item once its turn ended", () => {
    const markup = renderToStaticMarkup(
      <TaskListPreview
        items={[{ id: "c", text: "Audit the repo", status: "in_progress" as const }]}
        interrupted
        onContinue={vi.fn()}
      />,
    );

    expect(markup).toContain("Interrupted");
    expect(markup).not.toContain("animate-spin");
  });

  it("keeps Continue disabled while another turn runs", () => {
    const markup = renderToStaticMarkup(
      <TaskListPreview
        items={items}
        interrupted
        canContinue={false}
        onContinue={vi.fn()}
      />,
    );

    expect(markup).toContain("Turn ended");
    expect(markup).toContain('disabled=""');

    const enabled = renderToStaticMarkup(
      <TaskListPreview
        items={items}
        interrupted
        canContinue
        onContinue={vi.fn()}
      />,
    );
    expect(enabled).not.toContain('disabled=""');
  });
});

describe("TaskListPreview dismiss", () => {
  it("offers a dismiss control on a settled card", () => {
    const markup = renderToStaticMarkup(
      <TaskListPreview
        items={items}
        interrupted
        onContinue={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );

    expect(markup).toContain("Dismiss tasks");
  });

  it("keeps the control off while the turn is running", () => {
    const markup = renderToStaticMarkup(
      <TaskListPreview
        items={items}
        onContinue={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );

    expect(markup).not.toContain("Dismiss tasks");
  });
});
