import { expect, it } from "vitest";
import { loadLocale, t } from "../../../shared/lib/locale";
import {
  projectConfigNeedsSecretWarning,
  scopeLabel,
  transportLabel,
} from "./McpSettingsFormat";

it("labels provider scopes and transports", () => {
  const tr = (key: Parameters<typeof t>[1]) => t(loadLocale(), key);
  expect(scopeLabel("project", tr)).toBe("Project");
  expect(scopeLabel("user", tr)).toBe("User");
  expect(scopeLabel("local", tr)).toBe("local");
  expect(transportLabel("stdio", tr)).toBe("Local");
  expect(transportLabel("https", tr)).toBe("Remote");
  expect(transportLabel("custom", tr)).toBe("custom");
});

it("only warns about secrets in project scope", () => {
  const withHeaders =
    '{"url":"https://example.com/mcp","headers":{"Authorization":"Bearer x"}}';
  const withEmptyEnv = '{"environment":{}}';
  const nested = '{"mcpServers":{"docs":{"env":{"TOKEN":"x"}}}}';

  expect(projectConfigNeedsSecretWarning("project", withHeaders)).toBe(true);
  expect(projectConfigNeedsSecretWarning("project", nested)).toBe(true);
  expect(projectConfigNeedsSecretWarning("project", withEmptyEnv)).toBe(false);
  expect(projectConfigNeedsSecretWarning("user", withHeaders)).toBe(false);
  expect(projectConfigNeedsSecretWarning("project", "{not json")).toBe(false);
});
