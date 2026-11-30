import { describe, expect, it } from "vitest";
import {
  newSession,
  type Session,
} from "../../sessions/model/session";
import {
  artifactCards,
  recordArtifactCard,
  removeArtifactCard,
  type ArtifactCard,
} from "./artifacts";

const card: ArtifactCard = {
  id: "artifact-report",
  kind: "document",
  title: "PR review",
};

function sessionWithTurns(): Session {
  const session = newSession("opencode", "/tmp");
  session.blocks = [
    { id: "turn", role: "user", text: "Review" },
    { id: "other", role: "user", text: "Later" },
  ];
  return session;
}

describe("document references", () => {
  it("keeps only the revised card when the same artifact is recorded twice in a turn", () => {
    const session = sessionWithTurns();
    const saved = recordArtifactCard(session, "turn", card);
    const retry = recordArtifactCard(saved, "turn", {
      ...card,
      summary: "Revised",
    });

    expect(artifactCards(retry.blocks)).toEqual([
      { ...card, summary: "Revised" },
    ]);
  });

  it("records the card on the target turn without touching the source session", () => {
    const session = sessionWithTurns();
    const saved = recordArtifactCard(session, "turn", card);
    const retry = recordArtifactCard(saved, "turn", {
      ...card,
      summary: "Revised",
    });

    expect(retry.blocks[0]?.artifactCards).toHaveLength(1);
    expect(retry.blocks[1]?.artifactCards).toBeUndefined();
    expect(session.blocks[0]?.artifactCards).toBeUndefined();
  });

  it("removes the requested card without changing the other turn or its reply", () => {
    const session = sessionWithTurns();
    const recorded = recordArtifactCard(session, "turn", card);
    const other = recordArtifactCard(recorded, "other", { ...card, id: "keep" });

    const removed = removeArtifactCard(other, card.id);

    expect(artifactCards(removed.blocks)).toEqual([{ ...card, id: "keep" }]);
    expect(removed.blocks[0]?.artifactCards).toBeUndefined();
    expect(removed.blocks[0]?.text).toBe("Review");
    expect(removed.blocks[1]).toBe(other.blocks[1]);
  });

  it("returns the same session when the card to remove is absent", () => {
    const session = sessionWithTurns();

    expect(removeArtifactCard(session, card.id)).toBe(session);
  });

  it("returns the same session when the card was already removed", () => {
    const session = sessionWithTurns();
    const recorded = recordArtifactCard(session, "turn", card);
    const removed = removeArtifactCard(recorded, card.id);

    expect(removeArtifactCard(removed, card.id)).toBe(removed);
  });
});
