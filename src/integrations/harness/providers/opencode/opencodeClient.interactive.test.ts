import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  harnessHttp: vi.fn(),
  openHarnessSse: vi.fn(),
  watchSse: vi.fn(),
}));

vi.mock("../../core/child", () => ({
  closeHarnessSse: vi.fn(),
  harnessHttp: mocks.harnessHttp,
  openHarnessSse: mocks.openHarnessSse,
  watchSse: mocks.watchSse,
}));

import { OpenCodeClient } from "./opencodeClient";

type Receiver = ((data: string) => void) | undefined;

function subscribed() {
  let receive: Receiver;
  mocks.watchSse.mockImplementation(
    (_id: string, callback: (data: string) => void) => {
      receive = callback;
    },
  );
  const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");
  const events: Record<string, unknown>[] = [];
  return {
    client,
    events,
    ready: client.subscribeEvents("thread", (event) => events.push(event)),
    emit: (event: Record<string, unknown>) => receive?.(JSON.stringify(event)),
  };
}

/** The real 2.1.4 `form.created` frame, anonymized. */
const REAL_FORM = {
  id: "frm_1",
  sessionID: "ses_1",
  title: "Questions",
  metadata: {
    kind: "question",
    tool: { messageID: "msg_1", id: "call_1" },
  },
  fields: [
    {
      key: "q0",
      title: "Color",
      description: "Which color do you prefer?",
      type: "string",
      options: [
        {
          value: "Red",
          label: "Red",
          description: "Passion, energy, and confidence.",
        },
        {
          value: "Blue",
          label: "Blue",
          description: "Calm, trust, and reliability.",
        },
      ],
      custom: true,
    },
  ],
};

describe("OpenCodeClient v2 form mapping", () => {
  beforeEach(() => {
    mocks.harnessHttp.mockReset();
    mocks.harnessHttp.mockResolvedValue({ status: 204, body: "" });
    mocks.watchSse.mockReset();
  });

  it("keeps the field description, the option descriptions and custom", async () => {
    const { events, ready, emit } = subscribed();
    await ready;
    emit({ type: "form.created", data: { form: REAL_FORM } });

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: "question.asked",
      properties: {
        id: "frm_1",
        sessionID: "ses_1",
        questions: [
          {
            id: "q0",
            header: "Color",
            question: "Which color do you prefer?",
            multiple: false,
            custom: true,
            options: [
              {
                label: "Red",
                description: "Passion, energy, and confidence.",
              },
              {
                label: "Blue",
                description: "Calm, trust, and reliability.",
              },
            ],
          },
        ],
      },
    });
  });

  it("drops a form whose metadata kind is not a question", async () => {
    const { client, events, ready, emit } = subscribed();
    await ready;
    emit({
      type: "form.created",
      data: {
        form: { ...REAL_FORM, metadata: { kind: "config", tool: {} } },
      },
    });

    expect(events).toEqual([]);
    await expect(client.replyQuestion("frm_1", [["Blue"]])).rejects.toThrow(
      "is not pending",
    );
  });

  it("still treats a form without metadata as a question", async () => {
    const { events, ready, emit } = subscribed();
    await ready;
    const form: Record<string, unknown> = { ...REAL_FORM };
    delete form.metadata;
    emit({ type: "form.created", data: { form } });

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: "question.asked" });
  });

  it("forgets a form as soon as the server confirms it was replied", async () => {
    const { client, ready, emit } = subscribed();
    await ready;
    emit({ type: "form.created", data: { form: REAL_FORM } });
    emit({
      type: "form.replied",
      data: { id: "frm_1", sessionID: "ses_1", answer: { q0: "Blue" } },
    });

    // The server already settled it, so a duplicate answer must be a no-op
    // instead of turning the race into an ended turn.
    await expect(
      client.replyQuestion("frm_1", [["Blue"]]),
    ).resolves.toBeUndefined();
    expect(mocks.harnessHttp).not.toHaveBeenCalled();
  });

  it("forgets a permission as soon as the server confirms the reply", async () => {
    const { client, ready, emit } = subscribed();
    await ready;
    emit({
      type: "permission.asked",
      data: {
        id: "per_1",
        sessionID: "ses_1",
        action: "shell",
        resources: ["echo hi"],
      },
    });
    emit({
      type: "permission.replied",
      data: { sessionID: "ses_1", requestID: "per_1", reply: "once" },
    });

    await expect(
      client.replyPermission("per_1", "once"),
    ).resolves.toBeUndefined();
    expect(mocks.harnessHttp).not.toHaveBeenCalled();
  });
});
