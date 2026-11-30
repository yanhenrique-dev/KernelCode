import { expect, test } from "@playwright/test";

/**
 * Functional checks for the virtual history window. The performance numbers
 * live in transcript-performance.spec.ts; these guard the behavior a reader
 * notices: the oldest turn is reachable, the end stays pinned, and the DOM
 * stays bounded while scrolling through a long conversation.
 */

type PerfWindow = Window & {
  transcriptPerf: {
    turns: number;
    mountedTurns(): number;
    domNodes(): number;
    blockCount(): number;
    reveal(blockId: string): boolean;
    navigate(blockId: string, query?: string): boolean;
    appendBurst(): void;
    finishBurst(): void;
  };
};

type Page = import("@playwright/test").Page;
type Locator = import("@playwright/test").Locator;

async function openVirtual(page: Page, turns: number) {
  await page.goto(
    `/tests/browser/transcript-performance.html?turns=${turns}&virtual`,
  );
  await expect(page.locator("[data-transcript-turn]").last()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

/**
 * `reveal`/`navigate` only report that the command was accepted: the virtual
 * window mounts the target turn asynchronously, and under full-suite load it
 * can accept the command before the virtualizer has measured the scroller.
 * Poll the DOM and reissue the command until the turn is actually mounted,
 * instead of relying on a single 5s `toBeVisible`.
 */
async function commandTurn(
  page: Page,
  scroller: Locator,
  command: "reveal" | "navigate",
  blockId: string,
  turnId: string,
  query?: string,
) {
  await expect
    .poll(
      async () => {
        const accepted = await page.evaluate(
          ({ command, blockId, query }) =>
            command === "reveal"
              ? (window as PerfWindow).transcriptPerf.reveal(blockId)
              : (window as PerfWindow).transcriptPerf.navigate(blockId, query),
          { command, blockId, query },
        );
        if (!accepted) return false;
        const row = scroller.locator(`[data-transcript-turn="${turnId}"]`);
        return (await row.count()) > 0 && (await row.isVisible());
      },
      { timeout: 30_000 },
    )
    .toBe(true);
}

test("the oldest turn is reachable by scrolling, without paging", async ({
  page,
}) => {
  await openVirtual(page, 500);
  const scroller = page.locator(".agent-transcript");

  // A wheel releases the follow-the-end pin; a programmatic scrollTop alone
  // would be pulled back to the bottom by the transcript's own stick logic.
  await scroller.hover();
  await page.mouse.wheel(0, -200);
  await scroller.evaluate((el) => {
    el.scrollTop = 0;
  });
  await expect(scroller.locator('[data-transcript-turn="user-0"]')).toBeVisible();

  await scroller.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect(
    scroller.locator('[data-transcript-turn="user-499"]'),
  ).toBeVisible();
});

test("the window stays bounded while traversing a long history", async ({
  page,
}) => {
  await openVirtual(page, 500);
  const scroller = page.locator(".agent-transcript");
  for (let pass = 0; pass < 6; pass += 1) {
    await scroller.evaluate((el) => {
      el.scrollTop = 0;
    });
    await page.waitForTimeout(60);
    await scroller.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await page.waitForTimeout(60);
  }
  const counts = await page.evaluate(() => {
    const perf = (window as PerfWindow).transcriptPerf;
    return { mounted: perf.mountedTurns(), nodes: perf.domNodes() };
  });
  expect(counts.mounted).toBeLessThan(40);
  expect(counts.nodes).toBeLessThan(4_000);
});

test("a search result mounts the turn it belongs to", async ({ page }) => {
  await openVirtual(page, 500);
  const scroller = page.locator(".agent-transcript");
  await commandTurn(page, scroller, "reveal", "user-0", "user-0");
  await commandTurn(
    page,
    scroller,
    "navigate",
    "reply-120",
    "user-120",
    "Paragraph",
  );
});

async function turnOffset(
  scroller: import("@playwright/test").Locator,
  turnId: string,
): Promise<number> {
  return scroller.evaluate((el, id) => {
    const row = el.querySelector<HTMLElement>(
      `[data-transcript-turn="${id}"]`,
    );
    return row
      ? row.getBoundingClientRect().top - el.getBoundingClientRect().top
      : Number.NaN;
  }, turnId);
}

test("prepending an older page keeps the reader's place", async ({ page }) => {
  await page.goto(
    "/tests/browser/transcript-performance.html?turns=60&virtual&bottom&paged",
  );
  const scroller = page.locator(".agent-transcript");
  await expect(scroller.locator("[data-transcript-turn]").last()).toBeVisible();

  // Unpin, then park the oldest loaded turn at the top of the viewport.
  await scroller.hover();
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(150);
  await scroller.evaluate((el) => {
    el.scrollTop = 0;
  });
  await expect(
    scroller.locator('[data-transcript-turn="user-0"]'),
  ).toBeVisible();
  const before = await turnOffset(scroller, "user-0");

  await expect
    .poll(() =>
      page.evaluate(() => (window as PerfWindow).transcriptPerf.blockCount()),
    )
    .toBeGreaterThan(120);
  const after = await turnOffset(scroller, "user-0");

  expect(Math.abs(after - before)).toBeLessThan(40);
  expect(await scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
});

test("a bottom-aligned chat opens at the end", async ({ page }) => {
  await page.goto("/tests/browser/transcript-performance.html?turns=200&virtual&bottom");
  const scroller = page.locator(".agent-transcript");
  await expect(
    scroller.locator('[data-transcript-turn="user-199"]'),
  ).toBeVisible();
  await expect
    .poll(() =>
      scroller.evaluate(
        (el) => el.scrollHeight - el.clientHeight - el.scrollTop,
      ),
    )
    .toBeLessThanOrEqual(2);
});

test("a streamed burst stays pinned to the end", async ({ page }) => {
  await openVirtual(page, 500);
  const scroller = page.locator(".agent-transcript");
  await scroller.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await page.evaluate(() => {
    (window as PerfWindow).transcriptPerf.appendBurst();
  });
  await expect
    .poll(() =>
      scroller.evaluate(
        (el) => el.scrollHeight - el.clientHeight - el.scrollTop,
      ),
    )
    .toBeLessThanOrEqual(2);
  await page.evaluate(() => {
    (window as PerfWindow).transcriptPerf.finishBurst();
  });
  await expect
    .poll(() =>
      scroller.evaluate(
        (el) => el.scrollHeight - el.clientHeight - el.scrollTop,
      ),
    )
    .toBeLessThanOrEqual(2);
});
