// @vitest-environment happy-dom
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { saveEditDiffCounts } from "../../settings/model/displayPrefs";
import { saveLocale } from "../../../shared/lib/locale";
import type { Block } from "../model/session";
import {
  ActivityToolRow,
  KernelCodeCallRow,
  ToolCallSummary,
} from "./TranscriptToolCall";

const rejectedEdit: Block = {
  id: "edit-1",
  role: "tool",
  text: "Edit src/app.ts",
  tool: {
    kind: "edit",
    status: "failed",
    detail: "line 4: unexpected token",
    preview: {
      kind: "write",
      path: "src/app.ts",
      fileName: "app.ts",
      additions: 2,
      deletions: 1,
      lines: [
        { kind: "del", text: "old" },
        { kind: "add", text: "new" },
      ],
    },
  },
};

const completedShell: Block = {
  id: "shell-1",
  role: "tool",
  text: "pnpm test",
  tool: {
    kind: "shell",
    status: "completed",
    preview: { kind: "shell", title: "pnpm test" },
  },
};

const failedKernelCode: Block = {
  id: "app-1",
  role: "tool",
  text: "kernelcode app sessions.list --json",
  tool: {
    kind: "shell",
    status: "failed",
    detail: "{\n  \"error\": \"not signed in\"\n}",
  },
};

beforeEach(() => {
  localStorage.clear();
  saveLocale("en");
  saveEditDiffCounts(true);
});

describe("TranscriptToolCall DOM characterization", () => {
  it("keeps the rejected edit row and its disclosed output", () => {
    const markup = renderToStaticMarkup(
      <ActivityToolRow block={rejectedEdit} cwd="/repo" />,
    );

    expect(markup).toMatchInlineSnapshot(`"<div class="flex min-w-0 flex-col"><div aria-label="Failed tool call: Failed to edit file" class="group flex min-w-0 items-center gap-1.5 py-1"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" color="currentColor" class="size-3.5 shrink-0 text-content/50" stroke-width="1.75" stroke="currentColor" aria-hidden="true"><path d="M20 12L4 12" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75"></path></svg><div class="flex min-w-0 flex-1 cursor-pointer"><span class="flex min-w-0 flex-1 items-center gap-1.5 font-mono text-[13px]"><span class="shrink-0 font-sans text-sm text-red-400">Failed to edit file</span><button type="button" class="-my-0.5 flex min-w-0 cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-left hover:text-sky-300 flex-1 hover:bg-content/6 text-red-400 focus-visible:outline-2 focus-visible:outline-sky-400/60" aria-label="Preview changes: src/app.ts" aria-haspopup="dialog" aria-expanded="false"><span aria-hidden="true" class="inline-block shrink-0" style="width:16px;height:16px"></span><span class="min-w-0 truncate">src/app.ts</span><span class="flex shrink-0 items-center gap-1 font-sans text-[10.5px] font-semibold tabular-nums"><span class="text-diff-add-fg">+2</span><span class="text-diff-del-fg">-1</span></span></button></span></div><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" color="currentColor" class="size-3.5 shrink-0 text-red-400" stroke-width="2" stroke="currentColor" aria-hidden="true"><path d="M18 6L6.00081 17.9992M17.9992 18L6 6.00085" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path></svg><button type="button" aria-expanded="false" aria-label="Show error details for Edit src/app.ts" class="-m-1 shrink-0 rounded p-1"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" color="currentColor" class="size-3.5 text-red-400/60 transition-transform " stroke-width="1.75" stroke="currentColor" aria-hidden="true"><path d="M9.00005 6C9.00005 6 15 10.4189 15 12C15 13.5812 9 18 9 18" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75"></path></svg></button></div></div>"`);
  });

  it("keeps the completed shell row", () => {
    const markup = renderToStaticMarkup(
      <ActivityToolRow block={completedShell} cwd="/repo" />,
    );

    expect(markup).toMatchInlineSnapshot(`"<div class="flex min-w-0 flex-col"><div aria-label="Tool call: Ran command" class="flex min-w-0 items-center gap-1.5 py-1 cursor-pointer"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" color="currentColor" class="size-3.5 shrink-0 text-content/50" stroke-width="1.75" stroke="currentColor" aria-hidden="true"><path d="M20 12L4 12" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75"></path></svg><span class="flex min-w-0 flex-1 items-center gap-1.5 font-mono text-[13px]"><span class="shrink-0 font-sans text-sm text-content/50">Ran command</span><span class="flex min-w-0 flex-1 items-center gap-1.5 pl-1 text-content/85" title="pnpm test"><span class="min-w-0 truncate">pnpm test</span></span></span><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" color="currentColor" class="size-3.5 shrink-0 text-content/30 transition-transform " stroke-width="1.75" stroke="currentColor"><path d="M9.00005 6C9.00005 6 15 10.4189 15 12C15 13.5812 9 18 9 18" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75"></path></svg></div></div>"`);
  });

  it("keeps the failed KernelCode row", () => {
    const markup = renderToStaticMarkup(
      <KernelCodeCallRow
        block={failedKernelCode}
        call={{
          action: "sessions.list",
          label: "list sessions",
          command: "kernelcode app sessions.list --json",
        }}
      />,
    );

    expect(markup).toMatchInlineSnapshot(`"<link rel="preload" as="image" href="/kernelcode.png"/><div data-kernelcode-tool-call="sessions.list" class="min-w-0"><button type="button" aria-expanded="false" aria-label="Show error details for KernelCode: list sessions" class="flex w-full min-w-0 items-center gap-1.5 py-1 text-left"><span class="shrink-0 font-sans text-sm text-red-400">Ran</span><span class="flex min-w-0 max-w-full items-center gap-1 rounded bg-content/6 px-1 font-mono text-[13px] text-red-400" title="kernelcode app sessions.list"><img src="/kernelcode.png" alt="" width="16" height="16" class="shrink-0 size-3.5"/><span class="min-w-0 truncate">kernelcode app sessions.list</span></span><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" color="currentColor" class="size-3.5 shrink-0 text-red-400" stroke-width="2" stroke="currentColor" aria-hidden="true"><path d="M18 6L6.00081 17.9992M17.9992 18L6 6.00085" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path></svg><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" color="currentColor" class="size-3.5 shrink-0 text-red-400/60 transition-transform " stroke-width="1.75" stroke="currentColor" aria-hidden="true"><path d="M9.00005 6C9.00005 6 15 10.4189 15 12C15 13.5812 9 18 9 18" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75"></path></svg></button></div>"`);
  });

  it("keeps the file summary with diff counts", () => {
    const markup = renderToStaticMarkup(
      <ToolCallSummary
        label="Edit src/app.ts"
        preview={rejectedEdit.tool?.preview}
        cwd="/repo"
        status="rejected"
        failed
        onOpenDiff={() => {}}
      />,
    );

    expect(markup).toMatchInlineSnapshot(`"<span class="flex min-w-0 flex-1 items-center gap-1.5 font-mono text-[13px]"><span class="shrink-0 font-sans text-sm text-red-400">Edit</span><button type="button" class="-my-0.5 flex min-w-0 cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-left hover:text-sky-300 flex-1 hover:bg-content/6 text-red-400 focus-visible:outline-2 focus-visible:outline-sky-400/60" aria-label="Open src/app.ts" aria-haspopup="dialog" aria-expanded="false"><span aria-hidden="true" class="inline-block shrink-0" style="width:16px;height:16px"></span><span class="min-w-0 truncate">src/app.ts</span><span class="flex shrink-0 items-center gap-1 font-sans text-[10.5px] font-semibold tabular-nums"><span class="text-diff-add-fg">+2</span><span class="text-diff-del-fg">-1</span></span></button></span>"`);
  });
});
