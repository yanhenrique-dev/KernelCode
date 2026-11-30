import { expect, test, type Page } from "@playwright/test";

/**
 * Baseline and regression harness for the transcript's history window.
 *
 * Sizes are opt-in so the default browser suite stays quick:
 *   TRANSCRIPT_PERF_SIZES=200,2000 pnpm test:browser -- transcript-performance
 * The 20.000-turn size needs TRANSCRIPT_PERF_FULL=1.
 */

type PerfWindow = Window & {
  transcriptPerf: {
    turns: number;
    blocks: number;
    openMs(): number | null;
    domNodes(): number;
    mountedTurns(): number;
    startFrameSampling(): void;
    stopFrameSampling(): number[];
    appendBurst(): void;
    finishBurst(): void;
  };
};

const sizes = (process.env.TRANSCRIPT_PERF_SIZES ?? "200,2000")
  .split(",")
  .map((value) => Number(value.trim()))
  .filter((value) => Number.isFinite(value) && value > 0);
if (process.env.TRANSCRIPT_PERF_FULL === "1") sizes.push(20_000);

const percentiles = (gaps: number[]) => {
  const sorted = [...gaps].sort((a, b) => a - b);
  const at = (fraction: number) =>
    sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * fraction) - 1))];
  return {
    frames: sorted.length,
    p50: at(0.5),
    p95: at(0.95),
    max: sorted.at(-1) ?? 0,
  };
};

async function scrollSamples(page: Page): Promise<number[]> {
  return page.evaluate(async () => {
    const el = document.querySelector<HTMLElement>(".agent-transcript")!;
    const perf = (window as PerfWindow).transcriptPerf;
    const frame = () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    perf.startFrameSampling();
    const viewport = el.clientHeight;
    for (let pass = 0; pass < 6; pass += 1) {
      for (let step = 0; step < 8; step += 1) {
        el.scrollTop = Math.max(0, el.scrollTop - viewport / 4);
        await frame();
      }
      for (let step = 0; step < 8; step += 1) {
        el.scrollTop = Math.min(
          el.scrollHeight - el.clientHeight,
          el.scrollTop + viewport / 4,
        );
        await frame();
      }
    }
    return perf.stopFrameSampling();
  });
}

async function revealOldest(page: Page): Promise<{
  elapsedMs: number;
  clicks: number;
  reached: boolean;
}> {
  const scroller = page.locator(".agent-transcript");
  const started = Date.now();
  let clicks = 0;
  for (let attempt = 0; attempt < 400; attempt += 1) {
    if ((await scroller.locator('[data-transcript-turn="user-0"]').count()) > 0)
      break;
    await scroller.evaluate((el) => {
      el.scrollTop = 0;
    });
    const earlier = page
      .locator(".agent-transcript button")
      .filter({ hasText: /earlier|anteriores/i })
      .first();
    if ((await earlier.count()) > 0 && (await earlier.isVisible())) {
      await earlier.click();
      clicks += 1;
    }
    await page.waitForTimeout(40);
  }
  const reached =
    (await scroller.locator('[data-transcript-turn="user-0"]').count()) > 0;
  return { elapsedMs: Date.now() - started, clicks, reached };
}

for (const turns of sizes) {
  test(`transcript renders and scrolls with ${turns} turns`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    await page.goto(
      `/tests/browser/transcript-performance.html?turns=${turns}${
        process.env.TRANSCRIPT_PERF_VIRTUAL === "1" ? "&virtual" : ""
      }`,
    );
    await expect
      .poll(() =>
        page.evaluate(() => (window as PerfWindow).transcriptPerf?.openMs() ?? null),
      )
      .not.toBeNull();
    await expect(page.locator("[data-transcript-turn]").last()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    // The benchmark server optimizes dependencies on the first run and can
    // reload the page when it finishes; let that settle before the long
    // scroll sample, otherwise the evaluate loses its execution context.
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);

    const initial = await page.evaluate(() => {
      const perf = (window as PerfWindow).transcriptPerf;
      return {
        openMs: perf.openMs(),
        domNodes: perf.domNodes(),
        mountedTurns: perf.mountedTurns(),
      };
    });

    const scrollGaps = await scrollSamples(page);
    const scroll = percentiles(scrollGaps);

    const traverse = await revealOldest(page);
    const afterTraverse = await page.evaluate(() => {
      const perf = (window as PerfWindow).transcriptPerf;
      const memory = (
        performance as Performance & {
          memory?: { usedJSHeapSize: number };
        }
      ).memory;
      return {
        domNodes: perf.domNodes(),
        mountedTurns: perf.mountedTurns(),
        heapMB: memory ? memory.usedJSHeapSize / (1024 * 1024) : null,
      };
    });

    const streamGaps = await page.evaluate(async () => {
      const perf = (window as PerfWindow).transcriptPerf;
      perf.startFrameSampling();
      perf.appendBurst();
      // Sample a fixed window so the burst's settle work is included.
      await new Promise<void>((resolve) => setTimeout(resolve, 1200));
      perf.finishBurst();
      await new Promise<void>((resolve) => setTimeout(resolve, 300));
      return perf.stopFrameSampling();
    });
    const stream = percentiles(streamGaps);

    const result = {
      turns,
      blocks: await page.evaluate(
        () => (window as PerfWindow).transcriptPerf.blocks,
      ),
      open: percentiles([initial.openMs ?? 0]),
      initial,
      scroll,
      traverse,
      afterTraverse,
      stream,
    };

    await testInfo.attach("transcript-performance", {
      body: JSON.stringify(result, null, 2),
      contentType: "application/json",
    });
    console.log(`transcript-performance ${JSON.stringify(result)}`);

    expect(initial.openMs).not.toBeNull();
    expect(initial.mountedTurns).toBeGreaterThan(0);
    expect(traverse.reached).toBe(true);
  });
}
