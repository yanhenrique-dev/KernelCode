import { expect, test, type Page } from "@playwright/test";

type Harness = { unhandled: string[]; project: string };

declare global {
  interface Window {
    appHarness: Harness;
  }
}

async function openApp(page: Page, project = false) {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
    console.log("pageerror:", error.message);
  });
  page.on("console", (message) => {
    if (message.type() === "error") console.log("console:", message.text());
  });
  await page.goto(
    `/tests/browser/app.html${project ? "?project=e2e" : ""}`,
  );
  try {
    await page.locator(".workspace-background").waitFor({ timeout: 20_000 });
  } catch (error) {
    console.log("body:", (await page.locator("body").innerText()).slice(0, 2000));
    console.log(
      "unhandled:",
      await page.evaluate(() => window.appHarness?.unhandled),
    );
    throw error;
  }
  return errors;
}

test("boots the workspace shell without a project", async ({ page }) => {
  const errors = await openApp(page);
  const unhandled = await page.evaluate(() => window.appHarness.unhandled);

  expect(errors).toEqual([]);
  expect(unhandled).toEqual([]);
});

test("opens the seeded project", async ({ page }) => {
  const errors = await openApp(page, true);
  await expect(page.getByText("kernelcode-e2e").first()).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Send" }),
  ).toBeVisible();
  const unhandled = await page.evaluate(() => window.appHarness.unhandled);

  expect(errors).toEqual([]);
  expect(unhandled).toEqual([]);
});

test("opens settings", async ({ page }) => {
  const errors = await openApp(page, true);
  await page.getByRole("button", { name: "Settings (Ctrl+,)" }).click();
  await expect(page.getByPlaceholder("Search settings")).toBeVisible();
  const unhandled = await page.evaluate(() => window.appHarness.unhandled);

  expect(errors).toEqual([]);
  expect(unhandled).toEqual([]);
});

test("opens the inbox", async ({ page }) => {
  const errors = await openApp(page, true);
  await page.getByRole("button", { name: "Inbox", exact: true }).click();
  await expect(
    page.getByText("Add a connection to start using the Inbox."),
  ).toBeVisible();
  const unhandled = await page.evaluate(() => window.appHarness.unhandled);

  expect(errors).toEqual([]);
  expect(unhandled).toEqual([]);
});

test("opens notes", async ({ page }) => {
  const errors = await openApp(page, true);
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  await expect(page.getByText(/No notes yet/)).toBeVisible();
  const unhandled = await page.evaluate(() => window.appHarness.unhandled);

  expect(errors).toEqual([]);
  expect(unhandled).toEqual([]);
});

test("opens search", async ({ page }) => {
  const errors = await openApp(page, true);
  await page.getByRole("button", { name: "Search (Ctrl+K)" }).click();
  await expect(page.getByPlaceholder("Search everything...")).toBeVisible();
  const unhandled = await page.evaluate(() => window.appHarness.unhandled);

  expect(errors).toEqual([]);
  expect(unhandled).toEqual([]);
});
