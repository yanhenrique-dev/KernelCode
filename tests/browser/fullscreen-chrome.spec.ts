import { expect, test, type Page } from "@playwright/test";

type Box = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
};

const WIDTH = 594;
const HEIGHT = 369;

async function openFullscreen(page: Page, viewport = { width: WIDTH, height: HEIGHT }) {
  await page.setViewportSize(viewport);
  await page.addInitScript(() => {
    localStorage.setItem(
      "kernelcode.chatBackgroundConfig",
      JSON.stringify({
        v: 1,
        source: {
          kind: "image",
          path: "/tests/browser/fixtures/bg-landscape.svg",
        },
        effect: "gradient-blur",
        fit: "cover",
        opacity: { empty: 0.42, session: 0.36 },
      }),
    );
    localStorage.setItem("kernelcode.locale", "en");
    localStorage.setItem("kernelcode.projectRailOpen", "false");
    localStorage.setItem("kernelcode.sessionSidebarOpen", "false");
  });
  await page.goto("/tests/browser/app.html?project=e2e&fullscreen=1");
  await page.locator(".workspace-background").waitFor({ timeout: 20_000 });
  await page.waitForFunction(
    () =>
      getComputedStyle(document.documentElement)
        .getPropertyValue("--top-chrome-inset")
        .trim() === "40px",
  );
}

async function seedUsage(page: Page) {
  await page.evaluate(async () => {
    const { setCachedRateLimits } = await import(
      "/src/features/providers/model/rateLimitsCache.ts"
    );
    const now = Date.now();
    setCachedRateLimits("opencode", "default", {
      provider: "opencode",
      session: {
        usedPercent: 3,
        windowMinutes: 300,
        resetsAt: now + 2 * 3600_000,
      },
      weekly: {
        usedPercent: 46,
        windowMinutes: 10080,
        resetsAt: now + 86400_000,
      },
      monthly: {
        usedPercent: 48,
        windowMinutes: 43200,
        resetsAt: now + 20 * 86400_000,
      },
      updatedAt: now,
      error: null,
      status: "ok",
    });
  });
  const chip = page.getByRole("button", { name: /usage details/i }).first();
  await chip.waitFor({ timeout: 5_000 });
  await chip.click();
  await page.waitForTimeout(250);
}

async function popoverBox(page: Page) {
  return page.evaluate(() => {
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    if (!dialog) return null;
    const box = dialog.getBoundingClientRect();
    return {
      top: box.top,
      left: box.left,
      right: box.right,
      bottom: box.bottom,
      height: box.height,
      maxHeight: parseFloat(getComputedStyle(dialog).maxHeight),
      scrollHeight: dialog.scrollHeight,
      clientHeight: dialog.clientHeight,
    };
  });
}

async function chrome(page: Page) {
  return page.evaluate(() => {
    const header = document.querySelector<HTMLElement>("header");
    const box = header?.getBoundingClientRect();
    return box ? { top: box.top, bottom: box.bottom, height: box.height } : null;
  });
}

async function wallpaper(page: Page) {
  return page.evaluate(() => {
    const round = (n: number) => Math.round(n * 100) / 100;
    return [...document.querySelectorAll<HTMLElement>("[data-pane-id]")].map(
      (pane) => {
        const layer = pane.querySelector<HTMLElement>(
          ".gradient-blur-background",
        );
        const p = pane.getBoundingClientRect();
        const l = layer?.getBoundingClientRect();
        return {
          pane: {
            left: round(p.left),
            top: round(p.top),
            right: round(p.right),
            bottom: round(p.bottom),
          },
          layer: l
            ? {
                left: round(l.left),
                top: round(l.top),
                right: round(l.right),
                bottom: round(l.bottom),
              }
            : null,
          vars: {
            left: getComputedStyle(pane)
              .getPropertyValue("--chat-background-left")
              .trim(),
            top: getComputedStyle(pane)
              .getPropertyValue("--chat-background-top")
              .trim(),
            width: getComputedStyle(pane)
              .getPropertyValue("--chat-background-width")
              .trim(),
            height: getComputedStyle(pane)
              .getPropertyValue("--chat-background-height")
              .trim(),
          },
        };
      },
    );
  });
}

function expectCover(entry: Awaited<ReturnType<typeof wallpaper>>[number]) {
  expect(entry.layer).not.toBeNull();
  const layer = entry.layer as Box;
  const { pane } = entry;
  expect(layer.left).toBeLessThanOrEqual(pane.left + 1);
  expect(layer.top).toBeLessThanOrEqual(pane.top + 1);
  expect(layer.right).toBeGreaterThanOrEqual(pane.right - 1);
  expect(layer.bottom).toBeGreaterThanOrEqual(pane.bottom - 1);
}

test("fullscreen overlays stay below the title bar", async ({ page }) => {
  await openFullscreen(page);
  const top = await chrome(page);
  expect(top).not.toBeNull();
  expect(top!.height).toBe(40);
  expect(top!.bottom).toBe(40);

  await seedUsage(page);
  const box = await popoverBox(page);
  expect(box).not.toBeNull();
  expect(box!.top).toBeGreaterThanOrEqual(48);
  expect(box!.top).toBeGreaterThanOrEqual(top!.bottom + 8);
  expect(box!.left).toBeGreaterThanOrEqual(8);
  expect(box!.right).toBeLessThanOrEqual(WIDTH - 8);
  expect(box!.bottom).toBeLessThanOrEqual(HEIGHT - 8);

  // A tall surface must stop at the title bar instead of clamping to the
  // viewport padding (8 px).
  await page.evaluate(() => {
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const content = dialog?.firstElementChild;
    if (content instanceof HTMLElement) content.style.minHeight = "320px";
  });
  await page.waitForTimeout(300);
  const tall = await popoverBox(page);
  expect(tall).not.toBeNull();
  expect(tall!.top).toBeGreaterThanOrEqual(top!.bottom + 8);
  expect(tall!.bottom).toBeLessThanOrEqual(HEIGHT - 8);
  await page.evaluate(() => {
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const content = dialog?.firstElementChild;
    if (content instanceof HTMLElement) content.style.minHeight = "";
  });

  // A short viewport must scroll inside the popover instead of growing past
  // the title bar or off the screen.
  await page.setViewportSize({ width: WIDTH, height: 200 });
  await page.waitForTimeout(300);
  const short = await popoverBox(page);
  expect(short).not.toBeNull();
  expect(short!.top).toBeGreaterThanOrEqual(48);
  expect(short!.bottom).toBeLessThanOrEqual(200 - 8);
  expect(short!.scrollHeight).toBeGreaterThan(short!.clientHeight);
});

test("usage popover follows the usage chip when the layout reflows", async ({
  page,
}) => {
  await page.setViewportSize({ width: 958, height: 1080 });
  await page.goto("/tests/browser/app.html?project=e2e&fullscreen=1");
  await page.locator(".workspace-background").waitFor({ timeout: 20_000 });
  await page.waitForFunction(
    () =>
      getComputedStyle(document.documentElement)
        .getPropertyValue("--top-chrome-inset")
        .trim() === "40px",
  );
  await seedUsage(page);

  const before = await page.evaluate(() => {
    const chip = document.querySelector<HTMLElement>(
      '[aria-label*="usage details" i]',
    );
    const frame = document.querySelector<HTMLElement>(
      '[data-popover-side="top"]',
    );
    return chip && frame
      ? {
          chip: chip.getBoundingClientRect().left,
          frame: frame.getBoundingClientRect().left,
        }
      : null;
  });
  expect(before).not.toBeNull();
  expect(before!.frame).toBeCloseTo(before!.chip, 0);

  await page.keyboard.press("Control+b");
  await page.waitForTimeout(500);

  const after = await page.evaluate(() => {
    const chip = document.querySelector<HTMLElement>(
      '[aria-label*="usage details" i]',
    );
    const frame = document.querySelector<HTMLElement>(
      '[data-popover-side="top"]',
    );
    return chip && frame
      ? {
          chip: chip.getBoundingClientRect().left,
          frame: frame.getBoundingClientRect().left,
        }
      : null;
  });
  expect(after).not.toBeNull();
  expect(after!.chip).not.toBeCloseTo(before!.chip, 0);
  expect(after!.frame).toBeCloseTo(after!.chip, 0);
});

test("fullscreen wallpaper covers every pane and survives resizes", async ({
  page,
}) => {
  await openFullscreen(page);
  let panes = await wallpaper(page);
  expect(panes).toHaveLength(1);
  for (const pane of panes) {
    expect(pane.vars).toEqual({
      left: "0%",
      top: "0%",
      width: "100%",
      height: "100%",
    });
    expectCover(pane);
  }

  await page.keyboard.press("Control+d");
  await page.waitForTimeout(500);
  panes = await wallpaper(page);
  expect(panes).toHaveLength(2);
  for (const pane of panes) expectCover(pane);

  for (const [width, height] of [
    [594, 300],
    [500, 369],
    [700, 420],
    [594, 369],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(300);
    for (const pane of await wallpaper(page)) expectCover(pane);
  }
});
