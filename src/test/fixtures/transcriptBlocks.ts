import type { Block } from "../../features/sessions/model/session";

export function shell(
  id: string,
  status = "completed",
  approval?: Block["approval"],
): Block {
  return {
    id,
    role: "tool",
    text: "bash ls",
    tool: { kind: "shell", title: "bash ls", status },
    ...(approval ? { approval } : {}),
  };
}

export function edit(id: string, path = "src/App.tsx"): Block {
  const fileName = path.split("/").pop() ?? path;
  return {
    id,
    role: "tool",
    text: `Edited ${path}`,
    tool: {
      kind: "edit",
      title: `Edited ${path}`,
      status: "completed",
      preview: { kind: "write", path, fileName },
    },
  };
}

export function read(id: string, path = "src/App.tsx"): Block {
  const fileName = path.split("/").pop() ?? path;
  return {
    id,
    role: "tool",
    text: `Read ${path}`,
    tool: {
      kind: "read",
      title: `Read ${path}`,
      status: "completed",
      preview: { kind: "read", path, fileName },
    },
  };
}

export function search(id: string, query = "color tokens"): Block {
  return {
    id,
    role: "tool",
    text: `Find ${query}`,
    tool: {
      kind: "search",
      title: `Find ${query}`,
      status: "completed",
      preview: { kind: "search", query },
    },
  };
}

export function note(id: string, text: string): Block {
  return { id, role: "assistant", text };
}

export function thought(id: string, text = "Weighing the options."): Block {
  return { id, role: "reasoning", text };
}

export function status(id: string, text = "Advisor reviewed this turn"): Block {
  return { id, role: "system", text };
}

export function irc(id: string, text = "new message in #general"): Block {
  return {
    id,
    role: "system",
    text,
    interjection: { customType: "irc:incoming" },
  };
}

export function completion(id: string, startedAt: number): Block {
  return {
    id,
    role: "user",
    text: "{}",
    internal: true,
    appRequestId: `mono-completion-${id}`,
    sentAt: startedAt,
    startedAt,
    durationMs: 25_000,
  };
}
