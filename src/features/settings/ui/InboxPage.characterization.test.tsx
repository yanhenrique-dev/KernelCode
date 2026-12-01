// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { InboxPage } from "./InboxPage";
import { clearInboxCache, githubStatus } from "../../inbox/model/githubTasks";
import {
  disconnectGitlab,
  gitlabConnected,
  saveGitlabConfig,
} from "../../inbox/model/gitlab";
import {
  azureDevOpsConnected,
  disconnectAzureDevOps,
  saveAzureDevOpsConfig,
} from "../../inbox/model/azureDevOps";
import {
  disconnectLinear,
  linearConnected,
  listLinearTeams,
  loadHiddenLinearTeamIds,
  notifyLinearChange,
  saveHiddenLinearTeamIds,
  saveLinearToken,
  LINEAR_CHANGE_EVENT,
} from "../../inbox/model/linear";

const opener = vi.hoisted(() => ({
  openUrl: vi.fn(async () => undefined),
}));

vi.mock("../../../platform/tauri/opener", () => opener);

vi.mock("../../notifications/ui/ProjectNotificationSettings", () => ({
  ProjectNotificationSettings: () => null,
}));

vi.mock("./JiraSettings", () => ({
  JiraSettings: () => null,
}));

vi.mock("../../inbox/model/githubTasks", () => ({
  clearInboxCache: vi.fn(),
  githubStatus: vi.fn(),
}));

vi.mock("../../inbox/model/gitlab", () => ({
  disconnectGitlab: vi.fn(),
  gitlabConnected: vi.fn(),
  saveGitlabConfig: vi.fn(),
}));

vi.mock("../../inbox/model/azureDevOps", () => ({
  azureDevOpsConnected: vi.fn(),
  disconnectAzureDevOps: vi.fn(),
  saveAzureDevOpsConfig: vi.fn(),
}));

vi.mock("../../inbox/model/linear", () => ({
  disconnectLinear: vi.fn(),
  LINEAR_CHANGE_EVENT: "kernelcode:linear-change",
  linearConnected: vi.fn(),
  listLinearTeams: vi.fn(),
  loadHiddenLinearTeamIds: vi.fn(),
  notifyLinearChange: vi.fn(),
  saveHiddenLinearTeamIds: vi.fn(),
  saveLinearToken: vi.fn(),
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  vi.mocked(githubStatus).mockResolvedValue({
    connected: true,
    installed: true,
    authenticated: true,
  });
  vi.mocked(gitlabConnected).mockResolvedValue({
    connected: false,
    url: "https://gitlab.com",
  });
  vi.mocked(saveGitlabConfig).mockResolvedValue({
    connected: true,
    url: "https://gitlab.example.com",
  });
  vi.mocked(disconnectGitlab).mockResolvedValue({
    connected: false,
    url: "https://gitlab.com",
  });
  vi.mocked(azureDevOpsConnected).mockResolvedValue({
    connected: false,
    url: "https://dev.azure.com/myorg",
    organization: "myorg",
  });
  vi.mocked(saveAzureDevOpsConfig).mockResolvedValue({
    connected: true,
    url: "https://dev.azure.com/acme",
    organization: "acme",
  });
  vi.mocked(disconnectAzureDevOps).mockResolvedValue({
    connected: false,
    url: "https://dev.azure.com/myorg",
    organization: "myorg",
  });
  vi.mocked(linearConnected).mockResolvedValue({ connected: false });
  vi.mocked(saveLinearToken).mockResolvedValue({ connected: true });
  vi.mocked(disconnectLinear).mockResolvedValue({ connected: false });
  vi.mocked(listLinearTeams).mockResolvedValue([]);
  vi.mocked(loadHiddenLinearTeamIds).mockReturnValue([]);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

async function renderPage() {
  await act(async () => {
    root.render(createElement(InboxPage, { cwd: "/repo" }));
  });
}

async function flush() {
  await act(async () => {});
}

function section(id: string): HTMLElement {
  const found = container.querySelector<HTMLElement>(
    `[data-setting-id="${id}"]`,
  );
  if (!found) throw new Error(`no section ${id}`);
  return found;
}

function buttonIn(id: string, label: string): HTMLButtonElement {
  const found = [
    ...section(id).querySelectorAll<HTMLButtonElement>("button"),
  ].find((button) => button.textContent?.trim() === label);
  if (!found) throw new Error(`no button ${label} in ${id}`);
  return found;
}

async function typeInto(id: string, ariaLabel: string, value: string) {
  const field = section(id).querySelector<HTMLInputElement>(
    `input[aria-label="${ariaLabel}"]`,
  );
  if (!field) throw new Error(`no input ${ariaLabel} in ${id}`);
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it("renders the notification anchor and provider groups in order", async () => {
  await renderPage();

  const ids = [...container.querySelectorAll<HTMLElement>("[data-setting-id]")]
    .map((element) => element.dataset.settingId)
    .filter((id): id is string => id !== undefined);
  expect(ids).toEqual([
    "project-notifications",
    "github",
    "gitlab",
    "azuredevops",
    "jira",
    "linear",
  ]);
  expect(container.textContent).toContain("GitHub");
  expect(container.textContent).toContain("GitLab");
  expect(container.textContent).toContain("ADO");
  expect(container.textContent).toContain("Jira");
  expect(container.textContent).toContain("Linear");
  expect(section("github").textContent).toContain("Connected");
});

it("offers the GitHub CLI guide and checks the status again", async () => {
  vi.mocked(githubStatus).mockResolvedValue({
    connected: false,
    installed: false,
    authenticated: false,
  });

  await renderPage();
  expect(section("github").textContent).toContain("Not installed");

  await act(async () => buttonIn("github", "Installation guide").click());
  expect(opener.openUrl).toHaveBeenCalledWith("https://cli.github.com/");

  await act(async () => buttonIn("github", "Check again").click());
  expect(githubStatus).toHaveBeenCalledTimes(2);
});

it("reports a GitHub status failure without hiding the group", async () => {
  vi.mocked(githubStatus).mockRejectedValue(new Error("gh exploded"));

  await renderPage();

  expect(
    section("github").querySelector('[role="alert"]')?.textContent,
  ).toContain("gh exploded");
  expect(section("github").textContent).toContain("Connection");
});

it("connects and disconnects GitLab", async () => {
  await renderPage();
  await typeInto("gitlab", "GitLab access token", "glpat-secret");
  await act(async () => buttonIn("gitlab", "Connect").click());

  expect(saveGitlabConfig).toHaveBeenCalledWith(
    "https://gitlab.com",
    "glpat-secret",
  );
  expect(clearInboxCache).toHaveBeenCalled();
  expect(section("gitlab").textContent).toContain("https://gitlab.example.com");

  await act(async () => buttonIn("gitlab", "Disconnect").click());
  expect(disconnectGitlab).toHaveBeenCalledWith("https://gitlab.example.com");
});

it("connects Azure DevOps and clears the connection on failure", async () => {
  vi.mocked(saveAzureDevOpsConfig).mockRejectedValue(new Error("bad pat"));

  await renderPage();
  await typeInto("azuredevops", "Azure DevOps personal access token", "pat");
  await act(async () => buttonIn("azuredevops", "Connect").click());

  expect(saveAzureDevOpsConfig).toHaveBeenCalledWith(
    "https://dev.azure.com/myorg",
    "pat",
  );
  expect(
    section("azuredevops").querySelector('[role="alert"]')?.textContent,
  ).toContain("bad pat");
});

it("loads Linear teams, toggles their visibility and follows external changes", async () => {
  vi.mocked(linearConnected).mockResolvedValue({ connected: true });
  vi.mocked(listLinearTeams).mockResolvedValue([
    { id: "team-1", key: "ENG", name: "Engineering" },
    { id: "team-2", key: "OPS", name: "Operations" },
  ]);

  await renderPage();
  await flush();
  expect(section("linear").textContent).toContain("Engineering");

  const team = [
    ...section("linear").querySelectorAll<HTMLButtonElement>("button"),
  ].find((button) => button.textContent?.includes("Engineering"));
  expect(team?.getAttribute("aria-pressed")).toBe("true");
  await act(async () => team!.click());
  expect(saveHiddenLinearTeamIds).toHaveBeenCalledWith(["team-1"]);
  expect(clearInboxCache).toHaveBeenCalled();
  expect(team!.getAttribute("aria-pressed")).toBe("false");

  vi.mocked(loadHiddenLinearTeamIds).mockReturnValue(["team-1"]);
  await act(async () => {
    window.dispatchEvent(new Event(LINEAR_CHANGE_EVENT));
  });
  expect(team!.getAttribute("aria-pressed")).toBe("false");
});

it("connects and disconnects Linear", async () => {
  vi.mocked(linearConnected).mockResolvedValue({ connected: false });
  vi.mocked(listLinearTeams).mockResolvedValue([
    { id: "team-1", key: "ENG", name: "Engineering" },
  ]);

  await renderPage();
  await typeInto("linear", "Linear API key", "lin_api_secret");
  await act(async () => buttonIn("linear", "Connect").click());

  expect(saveLinearToken).toHaveBeenCalledWith("lin_api_secret");
  expect(notifyLinearChange).toHaveBeenCalled();
  expect(section("linear").textContent).toContain("Engineering");

  await act(async () => buttonIn("linear", "Disconnect").click());
  expect(disconnectLinear).toHaveBeenCalled();
  expect(notifyLinearChange).toHaveBeenCalledTimes(2);
});
