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

import { PUT } from "@/app/api/webhooks/config/route";

const ENV = ["VEXA_ADMIN_API_URL", "VEXA_ADMIN_API_KEY", "VEXA_API_URL"] as const;
const saved: Record<string, string | undefined> = {};

function mockFetch(gateway: () => Promise<Response>) {
  return vi.fn(async (url: string) => {
    if (String(url).includes("/user/webhook")) return gateway();
    return new Response(JSON.stringify({ data: {} }), { status: 200 });
  });
}

function put() {
  return PUT(
    new NextRequest("http://dash/api/webhooks/config", {
      method: "PUT",
      body: JSON.stringify({ endpoint_url: "https://example.test/hook" }),
    })
  );
}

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

describe("PUT /api/webhooks/config gateway sync", () => {
  it("logs a rejected gateway sync without leaking the token or URL", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", mockFetch(async () => new Response("no", { status: 502 })));
    const res = await put();
    expect(res.status).toBe(200);
    expect(warn).toHaveBeenCalledTimes(1);
    const line = String(warn.mock.calls[0][0]);
    expect(line).toContain("status=502");
    expect(line).not.toContain("user-token");
    expect(line).not.toContain("example.test");
  });

  it("logs a gateway sync that throws", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", mockFetch(async () => { throw new Error("ECONNREFUSED"); }));
    const res = await put();
    expect(res.status).toBe(200);
    expect(String(warn.mock.calls[0][0])).toContain("ECONNREFUSED");
  });

  it("stays quiet when the gateway accepts the sync", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", mockFetch(async () => new Response("{}", { status: 200 })));
    await put();
    expect(warn).not.toHaveBeenCalled();
  });
});
