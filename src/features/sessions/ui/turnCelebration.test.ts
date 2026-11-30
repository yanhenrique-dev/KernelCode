// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeConstellation } from "./OrchestratorConstellation";
import {
  makePlanBurst,
  planStepCount,
  PLAN_BURST_MS,
} from "./PlanStepsBurst";
import {
  motionIsReduced,
  shouldCelebrateTurn,
} from "./turnCelebration";

describe("turn celebrations", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.documentElement.removeAttribute("data-effects");
  });

  it("celebrates only a turn sent moments ago", () => {
    const now = 1_000_000;
    expect(shouldCelebrateTurn("fresh", now - 500, now)).toBe(true);
    expect(shouldCelebrateTurn("old", now - 60_000, now)).toBe(false);
    expect(shouldCelebrateTurn("unknown", undefined, now)).toBe(false);
    expect(shouldCelebrateTurn("hidden", now - 500, now, false)).toBe(false);
  });

  it("stands down when the app already resolved reduced effects", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    document.documentElement.dataset.effects = "reduced";
    expect(motionIsReduced()).toBe(true);
    document.documentElement.dataset.effects = "full";
    expect(motionIsReduced()).toBe(false);
  });

  it("stands down when the system asks for reduced motion", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
    }));
    expect(motionIsReduced()).toBe(true);
  });

  it("fits a short plan into a narrow bubble and caps a wide one", () => {
    expect(planStepCount(40)).toBe(2);
    expect(planStepCount(260)).toBe(3);
    expect(planStepCount(900)).toBe(4);
  });

  it("places plan marks evenly and keeps every ember inside the bubble", () => {
    const burst = makePlanBurst(640, () => 0.5);
    expect(burst.marks).toHaveLength(4);
    expect(burst.marks.map((mark) => mark.x)).toEqual([12.5, 37.5, 62.5, 87.5]);
    expect(burst.spanMs).toBe(480);
    for (const [index, mark] of burst.marks.entries()) {
      expect(mark.delay).toBe(220 + index * 160);
      expect(Math.sign(mark.drift)).toBe(index % 2 === 0 ? -1 : 1);
    }
    expect(burst.embers).toHaveLength(4);
    for (const ember of burst.embers) {
      expect(ember.x).toBeGreaterThanOrEqual(6);
      expect(ember.x).toBeLessThanOrEqual(94);
      expect(ember.delay + ember.duration).toBeLessThan(PLAN_BURST_MS);
    }
  });

  it("keeps every orchestrator node inside the bubble", () => {
    for (const [width, height] of [
      [60, 36],
      [320, 36],
      [720, 140],
    ]) {
      for (const random of [() => 0, () => 0.999, Math.random]) {
        const { hub, nodes } = makeConstellation(width, height, random);
        expect(hub.y).toBeLessThanOrEqual(height);
        for (const node of nodes) {
          expect(node.x).toBeGreaterThanOrEqual(0);
          expect(node.x).toBeLessThanOrEqual(width);
          expect(node.y).toBeGreaterThanOrEqual(0);
          expect(node.y).toBeLessThanOrEqual(height);
        }
      }
    }
  });

  it("fans agents out from the lead before any of them hand off", () => {
    const { hub, nodes } = makeConstellation(480, 80, () => 0.5);
    const agents = nodes.filter((node) => !node.child);
    const children = nodes.filter((node) => node.child);
    expect(agents.every((node) => node.from === hub)).toBe(true);
    expect(children.length).toBeGreaterThan(0);
    for (const child of children) {
      const parent = agents.find(
        (agent) => agent.x === child.from.x && agent.y === child.from.y,
      );
      expect(parent).toBeDefined();
      expect(child.delay).toBeGreaterThanOrEqual(parent!.delay + parent!.draw);
    }
  });
});
