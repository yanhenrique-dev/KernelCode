import { describe, expect, it } from "vitest";
import type { AgentModel, LastModelChoice } from "./models";
import { recentPickerModels } from "./models";

const models: AgentModel[] = [
  { id: "opencode:flash", harness: "opencode", name: "Flash" },
  { id: "opencode:other", harness: "opencode", name: "Other model" },
];

const find = (id: string) => models.find((model) => model.id === id);

function recent(...ids: string[]): LastModelChoice[] {
  return ids.map((id) => {
    const model = models.find((item) => item.id === id);
    if (!model) throw new Error(`unknown test model ${id}`);
    return { harness: model.harness, model: model.id };
  });
}

describe("recentPickerModels", () => {
  it("keeps visible recents and puts the current model last", () => {
    const result = recentPickerModels(
      find("opencode:flash")!,
      recent("opencode:other", "opencode:flash"),
      find,
      ["opencode"],
    );
    expect(result.map((model) => model.id)).toEqual([
      "opencode:other",
      "opencode:flash",
    ]);
  });

  it("drops every entry when the harness is hidden", () => {
    const result = recentPickerModels(
      find("opencode:flash")!,
      recent("opencode:flash", "opencode:other"),
      find,
      [],
    );
    expect(result).toEqual([]);
  });

  it("does not append the current model when it is already recent", () => {
    const result = recentPickerModels(
      find("opencode:flash")!,
      recent("opencode:other", "opencode:flash"),
      find,
      ["opencode"],
    );
    expect(result.map((model) => model.id)).toEqual([
      "opencode:other",
      "opencode:flash",
    ]);
  });

  it("ignores recent entries that no longer resolve", () => {
    const result = recentPickerModels(
      find("opencode:flash")!,
      [...recent("opencode:other"), { harness: "opencode", model: "gone" }],
      find,
      ["opencode"],
    );
    expect(result.map((model) => model.id)).toEqual([
      "opencode:other",
      "opencode:flash",
    ]);
  });
});
