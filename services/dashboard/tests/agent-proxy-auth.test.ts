import { afterEach, describe, expect, it, vi } from "vitest";

let token: string | undefined;
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (n: string) => (n === "vexa-token" && token ? { value: token } : undefined) }),
}));

import { GET, POST, PUT, DELETE } from "../src/app/api/agent/[...path]/route";

const ctx = { params: Promise.resolve({ path: ["workspaces"] }) };
const req = (method: string) => new Request("http://x/api/agent/workspaces", { method, body: method === "GET" ? undefined : "{}" }) as never;

afterEach(() => { token = undefined; vi.unstubAllGlobals(); });

describe("/api/agent proxy", () => {
  it.each([["GET", GET], ["POST", POST], ["PUT", PUT], ["DELETE", DELETE]] as const)(
    "%s without a user cookie is 401 and never reaches the agent API", async (m, h) => {
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      const res = await h(req(m), ctx);
      expect(res.status).toBe(401);
      expect(fetchMock).not.toHaveBeenCalled();
    });

  it("forwards with the service token when signed in", async () => {
    token = "user-token";
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await GET(req("GET"), ctx);
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
