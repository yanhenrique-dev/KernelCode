// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
import type { Artifact, ArtifactUpsert } from "../../artifacts/data/artifacts";
import { newSession } from "../../sessions/model/session";
import { handleAgentApp, type AgentAppHost } from "./agentApp";

const artifact = {
  id: "artifact-1",
  kind: "html",
  title: "Visual",
  body: "<p>a</p>",
  createdAt: 1,
  updatedAt: 1,
} satisfies Artifact;

function host() {
  const saveArtifact = vi.fn(
    async (upsert: ArtifactUpsert): Promise<Artifact> => ({
      ...artifact,
      ...upsert,
    }),
  );
  const postArtifact = vi.fn();
  const value = {
    isMono: () => true,
    monoOf: () => ({ id: "mono-1", projects: [] }),
    artifact: async (id: string) => (id === artifact.id ? artifact : null),
    artifacts: async () => [artifact],
    saveArtifact,
    postArtifact,
  } as unknown as AgentAppHost;
  return { value, saveArtifact, postArtifact };
}

it("revises an html artifact by id without turning it into a document", async () => {
  const source = newSession("opencode", "/tmp/project", "codex:test");
  source.id = "agent";
  const h = host();

  const result = await handleAgentApp(
    source,
    "req-1",
    "artifacts.write",
    { id: artifact.id, body: "<p>b</p>" },
    h.value,
  );

  expect(h.saveArtifact).toHaveBeenCalledWith(
    expect.objectContaining({ id: artifact.id, kind: "html" }),
  );
  expect(result).toMatchObject({ id: artifact.id, kind: "html" });
});
