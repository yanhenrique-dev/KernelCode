// @vitest-environment happy-dom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { t } from "../../../shared/lib/locale";
import type { Block } from "../model/session";
import { ActivityToolRow } from "./TranscriptToolCall";

const shell = (status: string, approval?: { requestId: number }): Block => ({
  id: "shell",
  role: "tool",
  text: "pnpm test",
  tool: { kind: "shell", status },
  ...(approval ? { approval } : {}),
});

const write = (status: string): Block => ({
  id: "write",
  role: "tool",
  text: "write",
  tool: {
    kind: "write",
    status,
    preview: { kind: "write", path: "src/app.ts" },
  },
});

const render = (block: Block) =>
  renderToStaticMarkup(<ActivityToolRow block={block} />);

describe("activity row copy", () => {
  it("never prints the provider's raw shell name", () => {
    const waiting = render(shell("pending", { requestId: 1 }));
    const running = render(shell("running"));
    const done = render(shell("completed"));

    expect(waiting).toContain(t("en", "transcript.activity.shell_waiting"));
    expect(waiting).toContain("pnpm test");
    expect(running).toContain(t("en", "transcript.activity.shell_running"));
    expect(done).toContain(t("en", "transcript.activity.shell_done"));
    expect(waiting + running + done).not.toContain(">bash<");
  });

  it("speaks an edit by its state and keeps the file", () => {
    const running = render(write("running"));
    const done = render(write("completed"));

    expect(running).toContain(t("en", "transcript.activity.edit_running"));
    expect(running).toContain("src/app.ts");
    expect(done).toContain(t("en", "transcript.activity.edit_done"));
    expect(running + done).not.toContain(">write<");
  });
});
