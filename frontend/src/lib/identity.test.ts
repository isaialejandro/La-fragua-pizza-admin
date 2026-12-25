import { beforeEach, describe, expect, it, vi } from "vitest";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** As a page load would see it: nothing remembered but what is stored. */
async function load() {
  vi.resetModules();
  return import("./identity");
}

beforeEach(() => localStorage.clear());

describe("identities", () => {
  it("mints version 4 UUIDs, each one new", async () => {
    const { newUuid } = await load();

    expect(newUuid()).toMatch(UUID);
    expect(newUuid()).not.toBe(newUuid());
  });

  it("keeps the device's id across reloads", async () => {
    const first = (await load()).deviceId();

    expect(first).toMatch(UUID);
    expect((await load()).deviceId()).toBe(first);
  });

  it("still works, for one page load, where storage is blocked", async () => {
    const blocked = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const { deviceId } = await load();

    expect(deviceId()).toMatch(UUID);
    expect(deviceId()).toBe(deviceId());
    blocked.mockRestore();
  });
});
