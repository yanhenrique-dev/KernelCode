import { expect, test, type Page } from "@playwright/test";

const SIZES = {
  landscape: [1600, 900],
  portrait: [900, 1600],
  panorama: [2100, 900],
  square: [1000, 1000],
} as const;

type ImageName = keyof typeof SIZES;
type Mode = "image" | "empty" | "session";
type Box = { left: number; top: number; width: number; height: number; aspect: number };
type Measurement = {
  state: {
    image: ImageName;
    width: number;
    mode: Mode;
    layout: {
      zoom: number;
      focal: { x: number; y: number };
    };
    imageSize: { width: number; height: number } | null;
  };
  stage: Box | null;
  frame: Box | null;
  chat: Box | null;
  img: Box | null;
  pad: Box | null;
  padFrame: Box | null;
  padImg: Box | null;
};

declare global {
  interface Window {
    chatBgHarness: {
      setImage: (image: ImageName) => void;
      setWidth: (width: number) => void;
      setMode: (mode: Mode) => void;
      setLayout: (patch: Record<string, unknown>) => void;
      setTheme: (theme: "light" | "dark") => void;
      measure: () => Measurement;
    };
  }
}

async function open(page: Page) {
  await page.goto("/tests/browser/chat-bg-preview.html");
  await page.waitForFunction(() => Boolean(window.chatBgHarness));
  await page.waitForFunction(() =>
    document.documentElement.classList.contains("chat-background-effect-ready"),
  );
}

async function setImage(page: Page, image: ImageName) {
  await page.evaluate((value) => window.chatBgHarness.setImage(value), image);
  const [width, height] = SIZES[image];
  await page.waitForFunction(
    (expected) => {
      const size = window.chatBgHarness.measure().state.imageSize;
      return size?.width === expected.width && size.height === expected.height;
    },
    { width, height },
  );
}

async function setMode(page: Page, mode: Mode) {
  await page.evaluate((value) => window.chatBgHarness.setMode(value), mode);
  await page.waitForFunction(
    (value) => window.chatBgHarness.measure().state.mode === value,
    mode,
  );
}

async function measure(page: Page) {
  return page.evaluate(() => window.chatBgHarness.measure());
}

function inside(inner: Box, outer: Box) {
  const slack = 0.75;
  expect(inner.left).toBeGreaterThanOrEqual(outer.left - slack);
  expect(inner.top).toBeGreaterThanOrEqual(outer.top - slack);
  expect(inner.left + inner.width).toBeLessThanOrEqual(
    outer.left + outer.width + slack,
  );
  expect(inner.top + inner.height).toBeLessThanOrEqual(
    outer.top + outer.height + slack,
  );
}

test("shows each image whole with the chat frame at every width", async ({
  page,
}) => {
  await open(page);

  for (const theme of ["dark", "light"] as const) {
    await page.evaluate((value) => window.chatBgHarness.setTheme(value), theme);
    for (const image of Object.keys(SIZES) as ImageName[]) {
      await setImage(page, image);
      const [imageWidth, imageHeight] = SIZES[image];
      const imageAspect = imageWidth / imageHeight;

      for (const width of [400, 600, 900]) {
        await page.evaluate((value) => window.chatBgHarness.setWidth(value), width);
        await setMode(page, "image");
        const data = await measure(page);

        expect(data.stage).not.toBeNull();
        expect(data.img).not.toBeNull();
        expect(data.frame).not.toBeNull();
        expect(data.img!.aspect).toBeCloseTo(imageAspect, 1);
        expect(data.img!.width).toBeLessThanOrEqual(data.stage!.width + 0.75);
        expect(data.img!.height).toBeLessThanOrEqual(data.stage!.height + 0.75);

        // The frame always has the chat pane aspect, never the image aspect.
        expect(data.frame!.aspect).toBeCloseTo(1.6, 1);
        inside(data.frame!, data.img!);
      }
    }
  }
});

test("keeps the chat preview in the pane aspect and the chosen visibility", async ({
  page,
}) => {
  await open(page);
  await setImage(page, "portrait");
  await page.evaluate(() => window.chatBgHarness.setWidth(900));

  for (const [mode, opacity] of [
    ["empty", "0.42"],
    ["session", "0.36"],
  ] as const) {
    await setMode(page, mode);
    const data = await measure(page);
    expect(data.chat).not.toBeNull();
    expect(data.chat!.aspect).toBeCloseTo(1.6, 1);
    expect(data.chat!.width).toBeLessThanOrEqual(data.stage!.width + 0.75);
    expect(data.chat!.height).toBeLessThanOrEqual(data.stage!.height + 0.75);
    const applied = await page.evaluate(() => {
      const fade = document.querySelector<HTMLElement>(".chat-background-fade");
      return fade ? getComputedStyle(fade).opacity : null;
    });
    expect(applied).toBe(opacity);
  }
});

test("moves the frame with zoom and focal point", async ({ page }) => {
  await open(page);
  await setImage(page, "landscape");
  await page.evaluate(() => window.chatBgHarness.setWidth(600));
  await setMode(page, "image");

  await page.evaluate(() =>
    window.chatBgHarness.setLayout({
      zoom: 2,
      focal: { x: 0, y: 0 },
    }),
  );
  await page.waitForFunction(
    () => window.chatBgHarness.measure().state.mode === "image",
  );
  // The frame follows the state on the next React render.
  await page.waitForTimeout(50);
  const topLeft = await measure(page);
  expect(topLeft.frame!.left).toBeCloseTo(topLeft.img!.left, 0);
  expect(topLeft.frame!.top).toBeCloseTo(topLeft.img!.top, 0);
  expect(topLeft.frame!.width).toBeLessThan(topLeft.img!.width * 0.6);
  expect(topLeft.frame!.height).toBeLessThan(topLeft.img!.height * 0.6);

  await page.evaluate(() =>
    window.chatBgHarness.setLayout({
      zoom: 2,
      focal: { x: 1, y: 1 },
    }),
  );
  await page.waitForTimeout(50);
  const bottomRight = await measure(page);
  expect(bottomRight.frame!.left + bottomRight.frame!.width).toBeCloseTo(
    bottomRight.img!.left + bottomRight.img!.width,
    0,
  );
  expect(bottomRight.frame!.top + bottomRight.frame!.height).toBeCloseTo(
    bottomRight.img!.top + bottomRight.img!.height,
    0,
  );
});

test("drags the frame over the image and nudges it with the keyboard", async ({
  page,
}) => {
  await open(page);
  await setImage(page, "landscape");
  await setMode(page, "image");
  await page.evaluate(() =>
    window.chatBgHarness.setLayout({
      zoom: 2,
      focal: { x: 0.5, y: 0.5 },
    }),
  );
  await page.waitForTimeout(80);

  const before = await measure(page);
  expect(before.padFrame).not.toBeNull();
  expect(before.padFrame!.width).toBeLessThan(before.padImg!.width);
  inside(before.padFrame!, before.padImg!);

  const startX = before.padFrame!.left + before.padFrame!.width / 2;
  const startY = before.padFrame!.top + before.padFrame!.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 20, startY, { steps: 4 });
  await page.mouse.up();
  const dragged = await measure(page);
  expect(dragged.state.layout.focal.x).toBeGreaterThan(
    before.state.layout.focal.x + 0.05,
  );
  expect(dragged.state.layout.focal.y).toBeCloseTo(0.5, 2);
  expect(dragged.frame!.left).toBeGreaterThan(before.frame!.left + 0.5);

  await page.locator("[data-focal-frame]").focus();
  await page.keyboard.press("ArrowLeft");
  const keyed = await measure(page);
  expect(keyed.state.layout.focal.x).toBeCloseTo(
    dragged.state.layout.focal.x - 0.01,
    2,
  );
});
