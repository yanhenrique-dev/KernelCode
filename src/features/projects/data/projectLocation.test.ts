import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveProjectLocation } from "../../../platform/tauri/fs";
import {
  forgetProjectLocation,
  rememberProjectLocation,
  synchronizeProjectLocation,
} from "./projectLocation";

vi.mock("../../../platform/tauri/fs", () => ({
  resolveProjectLocation: vi.fn(),
}));

function mockLocalStorage() {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
      removeItem: (key: string) => data.delete(key),
      clear: () => data.clear(),
      key: (index: number) => [...data.keys()][index] ?? null,
      get length() {
        return data.size;
      },
    },
  });
}

const originalLocalStorage = Object.getOwnPropertyDescriptor(
  globalThis,
  "localStorage",
);

beforeEach(() => {
  mockLocalStorage();
  vi.mocked(resolveProjectLocation).mockReset();
});

afterEach(() => {
  if (originalLocalStorage) {
    Object.defineProperty(globalThis, "localStorage", originalLocalStorage);
  } else {
    Reflect.deleteProperty(globalThis, "localStorage");
  }
});

describe("project location synchronization", () => {
  it("records an identity and uses it to follow a rename", async () => {
    vi.mocked(resolveProjectLocation)
      .mockResolvedValueOnce({ path: "/work/kernelcode", identity: "unix:1:2" })
      .mockResolvedValueOnce({
        path: "/work/kernelcode-personal",
        identity: "unix:1:2",
      });

    await rememberProjectLocation("/work/kernelcode");
    await expect(synchronizeProjectLocation("/work/kernelcode")).resolves.toEqual(
      {
        path: "/work/kernelcode-personal",
        identity: "unix:1:2",
        moved: true,
      },
    );
    expect(resolveProjectLocation).toHaveBeenLastCalledWith(
      "/work/kernelcode",
      "unix:1:2",
    );
  });

  it("cannot guess a rename before an identity has been recorded", async () => {
    vi.mocked(resolveProjectLocation).mockResolvedValueOnce(null);
    await expect(
      synchronizeProjectLocation("/work/missing"),
    ).resolves.toBeNull();
    expect(resolveProjectLocation).toHaveBeenCalledWith(
      "/work/missing",
      undefined,
    );
  });

  it("forgets the saved identity when a project is removed", async () => {
    vi.mocked(resolveProjectLocation)
      .mockResolvedValueOnce({ path: "/work/repo", identity: "unix:1:2" })
      .mockResolvedValueOnce(null);
    await rememberProjectLocation("/work/repo");
    forgetProjectLocation("/work/repo");
    await expect(synchronizeProjectLocation("/work/repo")).resolves.toBeNull();
    expect(resolveProjectLocation).toHaveBeenLastCalledWith(
      "/work/repo",
      undefined,
    );
  });

  it("returns a remote path untouched without consulting the filesystem", async () => {
    const remote = "remote://host-1/work/repo";
    await expect(synchronizeProjectLocation(remote)).resolves.toEqual({
      path: remote,
      identity: "",
      moved: false,
    });
    expect(resolveProjectLocation).not.toHaveBeenCalled();
  });

  it("keeps an identity saved while another project was being resolved", async () => {
    vi.mocked(resolveProjectLocation).mockResolvedValueOnce({
      path: "/work/kernelcode",
      identity: "unix:1:2",
    });
    await rememberProjectLocation("/work/kernelcode");

    vi.mocked(resolveProjectLocation)
      .mockImplementationOnce(async () => {
        await rememberProjectLocation("/work/other");
        return { path: "/work/kernelcode-personal", identity: "unix:1:2" };
      })
      .mockResolvedValueOnce({ path: "/work/other", identity: "unix:9:9" })
      .mockResolvedValueOnce(null);

    await synchronizeProjectLocation("/work/kernelcode");
    await synchronizeProjectLocation("/work/other");
    expect(resolveProjectLocation).toHaveBeenLastCalledWith(
      "/work/other",
      "unix:9:9",
    );
  });
});
