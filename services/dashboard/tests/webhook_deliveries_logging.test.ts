import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth-utils", () => ({
  getAuthenticatedUserId: async () => "7",
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => ({ name, value: "user-token" }),
  }),
}));

import { GET } from "@/app/api/webhooks/deliveries/route";

const ENV = ["VEXA_ADMIN_API_URL", "VEXA_ADMIN_API_KEY", "VEXA_API_URL"] as const;
const saved: Record<string, string | undefined> = {};

const get = () => GET(new NextRequest("http://dash/api/webhooks/deliveries"));

beforeEach(() => {
  for (const k of ENV) saved[k] = process.env[k];
  process.env.VEXA_ADMIN_API_URL = "http://admin";
  process.env.VEXA_ADMIN_API_KEY = "admin-key";
  process.env.VEXA_API_URL = "http://gateway";
});

afterEach(() => {
  for (const k of ENV) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("GET /api/webhooks/deliveries failure logging", () => {
  it("logs a listing that throws and still returns an empty list", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("ECONNREFUSED"); }));
    const res = await get();
    expect(res.status).toBe(200);
    expect((await res.json()).deliveries).toEqual([]);
    const line = String(warn.mock.calls[0][0]);
    expect(line).toContain("ECONNREFUSED");
    expect(line).not.toContain("user-token");
  });

  it("logs a rejected meetings fetch without leaking the token", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      String(url).includes("/meetings")
        ? new Response("no", { status: 503 })
        : new Response(JSON.stringify({ data: {} }), { status: 200 })));
    await get();
    expect(warn).toHaveBeenCalledTimes(1);
    const line = String(warn.mock.calls[0][0]);
    expect(line).toContain("status=503");
    expect(line).not.toContain("user-token");
  });

  it("stays quiet when both upstreams answer", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      String(url).includes("/meetings")
        ? new Response(JSON.stringify({ meetings: [] }), { status: 200 })
        : new Response(JSON.stringify({ data: {} }), { status: 200 })));
    await get();
    expect(warn).not.toHaveBeenCalled();
  });
});
