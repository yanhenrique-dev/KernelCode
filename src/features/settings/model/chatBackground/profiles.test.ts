// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { invoke, readBinaryFile } = vi.hoisted(() => ({
  invoke: vi.fn<(command: string, args?: unknown, options?: unknown) => Promise<unknown>>(),
  readBinaryFile: vi.fn<(path: string) => Promise<Uint8Array>>(),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("../../../../platform/tauri/fs", () => ({ readBinaryFile }));

import { CHAT_BACKGROUND_CONFIG_KEY } from "./config";
import {
  PROFILE_MAX_COUNT,
  PROFILES_KEY,
  PROFILE_SCHEDULE_DEFAULT,
  addProfile,
  buildProfileExport,
  deleteProfile,
  duplicateProfile,
  importProfile,
  isDayTime,
  loadProfileStore,
  parseClockTime,
  parseProfileExport,
  profileBackgroundImagePaths,
  renameProfile,
  saveCurrentAsProfile,
  saveProfileSchedule,
  saveProfileStore,
  scheduledProfileId,
  type BackgroundProfile,
} from "./profiles";

const HASH = "8f434346648f6b96df89dda901c5176b10a6d83961dd3c1ac88b59b2dc327aa4";

beforeEach(() => {
  localStorage.clear();
  invoke.mockReset();
  readBinaryFile.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

function failProfileWrites() {
  const originalSetItem = localStorage.setItem.bind(localStorage);
  vi.spyOn(localStorage, "setItem").mockImplementation((key, value) => {
    if (key === PROFILES_KEY) throw new Error("quota exceeded");
    originalSetItem(key, value);
  });
}

function config(path?: string) {
  return {
    v: 1 as const,
    ...(path ? { source: { kind: "image" as const, path } } : {}),
    effect: "none" as const,
  };
}

function seedProfile(
  id: string,
  name = id,
  patch: Partial<BackgroundProfile> = {},
): BackgroundProfile {
  return {
    id,
    name,
    config: config(),
    createdAt: 1,
    ...patch,
  };
}

describe("profile schedule", () => {
  it("parses only real clock times", () => {
    expect(parseClockTime("07:30")).toBe(450);
    expect(parseClockTime(" 23:59 ")).toBe(1439);
    expect(parseClockTime("24:00")).toBeNull();
    expect(parseClockTime("7:30")).toBeNull();
    expect(parseClockTime("noon")).toBeNull();
  });

  it("treats an equal or empty window as all day", () => {
    expect(isDayTime(0, "08:00", "08:00")).toBe(true);
    expect(isDayTime(600, "", "19:00")).toBe(true);
    expect(isDayTime(600, "07:00", "19:00")).toBe(true);
    expect(isDayTime(1200, "07:00", "19:00")).toBe(false);
  });

  it("wraps a window that crosses midnight", () => {
    expect(isDayTime(23 * 60, "22:00", "06:00")).toBe(true);
    expect(isDayTime(2 * 60, "22:00", "06:00")).toBe(true);
    expect(isDayTime(12 * 60, "22:00", "06:00")).toBe(false);
  });

  it("picks the profile for the current theme", () => {
    const profiles = [seedProfile("light"), seedProfile("dark")];
    const schedule = { ...PROFILE_SCHEDULE_DEFAULT, mode: "theme" as const, lightId: "light", darkId: "dark" };
    expect(scheduledProfileId(schedule, profiles, { dark: false, minutes: 0 })).toBe("light");
    expect(scheduledProfileId(schedule, profiles, { dark: true, minutes: 0 })).toBe("dark");
  });

  it("picks the profile for the current clock slot", () => {
    const profiles = [seedProfile("day"), seedProfile("night")];
    const schedule = {
      ...PROFILE_SCHEDULE_DEFAULT,
      mode: "clock" as const,
      dayId: "day",
      nightId: "night",
      dayStart: "07:00",
      dayEnd: "19:00",
    };
    expect(scheduledProfileId(schedule, profiles, { dark: false, minutes: 600 })).toBe("day");
    expect(scheduledProfileId(schedule, profiles, { dark: false, minutes: 1200 })).toBe("night");
  });

  it("ignores ids that no longer exist and the off mode", () => {
    const profiles = [seedProfile("kept")];
    const schedule = { ...PROFILE_SCHEDULE_DEFAULT, mode: "theme" as const, lightId: "gone" };
    expect(scheduledProfileId(schedule, profiles, { dark: false, minutes: 0 })).toBeNull();
    expect(
      scheduledProfileId(
        { ...PROFILE_SCHEDULE_DEFAULT, mode: "off" },
        profiles,
        { dark: true, minutes: 0 },
      ),
    ).toBeNull();
  });
});

describe("profile store", () => {
  it("round trips a profile and trims the name", () => {
    const profile = addProfile("  Noite  ", config("/bg/a.png"));
    expect(profile?.name).toBe("Noite");
    expect(loadProfileStore().profiles).toEqual([profile]);
  });

  it("refuses empty and oversized names", () => {
    expect(addProfile("   ", config())).toBeNull();
    expect(addProfile("x".repeat(81), config())).toBeNull();
  });

  it("keeps the stored file when it belongs to a future version", () => {
    localStorage.setItem(PROFILES_KEY, JSON.stringify({ v: 2, profiles: [] }));
    expect(loadProfileStore().profiles).toEqual([]);
    expect(saveProfileStore({ profiles: [], schedule: PROFILE_SCHEDULE_DEFAULT })).toBe(false);
    expect(JSON.parse(localStorage.getItem(PROFILES_KEY) ?? "").v).toBe(2);
  });

  it("does not report a new profile when the write fails", () => {
    failProfileWrites();
    expect(addProfile("A", config())).toBeNull();
    expect(loadProfileStore().profiles).toEqual([]);
  });

  it("does not report a duplicate when the write fails", () => {
    const profile = addProfile("A", config()) as BackgroundProfile;
    failProfileWrites();
    expect(duplicateProfile(profile.id, "B")).toBeNull();
    expect(loadProfileStore().profiles).toHaveLength(1);
  });

  it("does not report a rename when the write fails", () => {
    const profile = addProfile("A", config()) as BackgroundProfile;
    failProfileWrites();
    expect(renameProfile(profile.id, "B")).toBe(false);
    expect(loadProfileStore().profiles[0]?.name).toBe("A");
  });

  it("does not report a schedule when the write fails", () => {
    const profile = addProfile("A", config()) as BackgroundProfile;
    failProfileWrites();
    expect(
      saveProfileSchedule({
        ...PROFILE_SCHEDULE_DEFAULT,
        mode: "theme",
        lightId: profile.id,
      }),
    ).toBeNull();
    expect(loadProfileStore().schedule).toEqual(PROFILE_SCHEDULE_DEFAULT);
  });

  it("drops duplicate ids and caps the count", () => {
    const profiles = [
      seedProfile("a"),
      seedProfile("a", "again"),
      ...Array.from({ length: PROFILE_MAX_COUNT }, (_, index) =>
        seedProfile(`p${index}`),
      ),
    ];
    localStorage.setItem(PROFILES_KEY, JSON.stringify({ v: 1, profiles }));
    const loaded = loadProfileStore().profiles;
    expect(loaded).toHaveLength(PROFILE_MAX_COUNT);
    expect(new Set(loaded.map((profile) => profile.id)).size).toBe(PROFILE_MAX_COUNT);
  });

  it("renames, duplicates and deletes", () => {
    const profile = addProfile("A", config()) as BackgroundProfile;
    const copy = duplicateProfile(profile.id, "B");
    expect(copy?.config).toEqual(profile.config);
    expect(copy?.config).not.toBe(profile.config);
    expect(renameProfile(profile.id, "C")).toBe(true);
    expect(loadProfileStore().profiles.map((entry) => entry.name)).toEqual([
      "B",
      "C",
    ]);
    expect(deleteProfile(profile.id)).toBe(true);
    expect(loadProfileStore().profiles.map((entry) => entry.id)).toEqual([
      copy?.id,
    ]);
  });

  it("clears schedule slots that pointed at the deleted profile", () => {
    const day = addProfile("Day", config()) as BackgroundProfile;
    const night = addProfile("Night", config()) as BackgroundProfile;
    saveProfileSchedule({
      ...PROFILE_SCHEDULE_DEFAULT,
      mode: "clock",
      dayId: day.id,
      nightId: night.id,
    });
    deleteProfile(night.id);
    const { schedule } = loadProfileStore();
    expect(schedule.dayId).toBe(day.id);
    expect(schedule.nightId).toBeUndefined();
  });

  it("lists the images profiles still reference", () => {
    addProfile("A", config("/bg/a.png"));
    addProfile("B", config());
    expect(profileBackgroundImagePaths()).toEqual(["/bg/a.png"]);
  });

  it("copies the current image so the profile survives a new background", async () => {
    localStorage.setItem(
      CHAT_BACKGROUND_CONFIG_KEY,
      JSON.stringify(config("/bg/current.png")),
    );
    readBinaryFile.mockResolvedValue(new Uint8Array([104, 105]));
    invoke.mockResolvedValue("/bg/profile-copy.png");
    const profile = await saveCurrentAsProfile("Current");
    expect(invoke).toHaveBeenCalledWith(
      "save_profile_background_bytes",
      expect.any(Uint8Array),
    );
    expect(profile?.config.source).toEqual({
      kind: "image",
      path: "/bg/profile-copy.png",
    });
  });

  it("refuses to profile an image in an unsupported format", async () => {
    localStorage.setItem(
      CHAT_BACKGROUND_CONFIG_KEY,
      JSON.stringify(config("/bg/current.svg")),
    );
    await expect(saveCurrentAsProfile("Current")).resolves.toBeNull();
    expect(readBinaryFile).not.toHaveBeenCalled();
  });
});

describe("profile export", () => {
  it("replaces the absolute path with the content hash", async () => {
    readBinaryFile.mockResolvedValue(new Uint8Array([104, 105]));
    const json = await buildProfileExport(seedProfile("a", "Noite", { config: config("/bg/a.png") }));
    const parsed = JSON.parse(json);
    expect(parsed.config.source).toEqual({ kind: "image", path: `hash:${HASH}` });
    expect(parsed.images[HASH]).toEqual({ ext: "png", data: "aGk=" });
  });

  it("refuses to export an unknown image format", async () => {
    await expect(
      buildProfileExport(seedProfile("a", "Noite", { config: config("/bg/a.txt") })),
    ).rejects.toThrow("not supported");
  });

  it("rejects invalid JSON and a future version", () => {
    expect(() => parseProfileExport("{")).toThrow("JSON");
    expect(() =>
      parseProfileExport(JSON.stringify({ v: 2, name: "x", config: config() })),
    ).toThrow("version");
  });

  it("rejects an image path that is not a content hash", async () => {
    readBinaryFile.mockResolvedValue(new Uint8Array([104, 105]));
    const exported = JSON.parse(
      await buildProfileExport(seedProfile("a", "Noite", { config: config("/bg/a.png") })),
    );
    exported.config.source = { kind: "image", path: "/etc/passwd" };
    expect(() => parseProfileExport(JSON.stringify(exported))).toThrow("missing");
  });

  it("rejects a reference with no embedded image", () => {
    expect(() =>
      parseProfileExport(
        JSON.stringify({
          v: 1,
          name: "x",
          config: { v: 1, source: { kind: "image", path: `hash:${HASH}` } },
          images: {},
        }),
      ),
    ).toThrow("missing");
  });

  it("rejects non-hash keys, unknown extensions and too many images", () => {
    const envelope = (images: Record<string, unknown>) =>
      JSON.stringify({
        v: 1,
        name: "x",
        config: { v: 1, source: { kind: "none" } },
        images,
      });
    expect(() => parseProfileExport(envelope({ "../evil": { ext: "png", data: "aGk=" } }))).toThrow(
      "content hashes",
    );
    expect(() =>
      parseProfileExport(envelope({ [HASH]: { ext: "svg", data: "aGk=" } })),
    ).toThrow("format");
    const many = Object.fromEntries(
      Array.from({ length: 9 }, (_, index) => [
        index.toString(16).padStart(64, "0"),
        { ext: "png", data: "aGk=" },
      ]),
    );
    expect(() => parseProfileExport(envelope(many))).toThrow("too many");
  });

  it("writes the image before storing the profile", async () => {
    readBinaryFile.mockResolvedValue(new Uint8Array([104, 105]));
    const json = await buildProfileExport(seedProfile("a", "Noite", { config: config("/bg/a.png") }));
    invoke.mockResolvedValue("/bg/profile-a.png");
    const profile = await importProfile(json);
    expect(invoke).toHaveBeenCalledWith(
      "save_profile_background_bytes",
      expect.any(Uint8Array),
    );
    expect(profile.config.source).toEqual({
      kind: "image",
      path: "/bg/profile-a.png",
    });
    expect(loadProfileStore().profiles).toHaveLength(1);
  });

  it("writes nothing when the envelope is invalid", async () => {
    await expect(importProfile('{"v":1}')).rejects.toThrow();
    expect(invoke).not.toHaveBeenCalled();
    expect(loadProfileStore().profiles).toEqual([]);
  });
});
