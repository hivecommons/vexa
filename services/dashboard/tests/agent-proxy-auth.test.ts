import { afterEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.VEXA_API_URL = "http://gateway.test";
  process.env.AGENT_API_URL = "http://agent-api.test";
  process.env.AGENT_API_TOKEN = "svc-token";
});

let token: string | undefined;
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (n: string) => (n === "vexa-token" && token ? { value: token } : undefined) }),
}));

import { GET, POST, PUT, DELETE } from "../src/app/api/agent/[...path]/route";

const ctx = { params: Promise.resolve({ path: ["workspaces"] }) };
const req = (method: string) => new Request("http://x/api/agent/workspaces", { method, body: method === "GET" ? undefined : "{}" }) as never;

// The gateway's /auth/me decides whether the cookie holds a real session.
const me = (ok: boolean) =>
  new Response(JSON.stringify(ok ? { user_id: 1, email: "u@example.com" } : { error: "Invalid token" }), { status: ok ? 200 : 401 });

// fetch stand-in: serves the gateway /auth/me call, everything else is the agent API.
function stubGateway(meResponse: Response) {
  return vi.fn(async (input: RequestInfo | URL) => {
    if (String(input instanceof Request ? input.url : input).includes("/auth/me")) return meResponse;
    return new Response("{}", { status: 200 });
  });
}

afterEach(() => { token = undefined; vi.unstubAllGlobals(); });

describe("/api/agent proxy", () => {
  it.each([["GET", GET], ["POST", POST], ["PUT", PUT], ["DELETE", DELETE]] as const)(
    "%s without a user cookie is 401 and never fetches", async (m, h) => {
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      const res = await h(req(m), ctx);
      expect(res.status).toBe(401);
      expect(fetchMock).not.toHaveBeenCalled();
    });

  it.each([["GET", GET], ["POST", POST], ["PUT", PUT], ["DELETE", DELETE]] as const)(
    "%s with a cookie the gateway rejects is 401 and never reaches the agent API", async (m, h) => {
      token = "bogus-token";
      const fetchMock = stubGateway(me(false));
      vi.stubGlobal("fetch", fetchMock);
      const res = await h(req(m), ctx);
      expect(res.status).toBe(401);
      // Only the gateway /auth/me lookup happened; the agent API saw no request.
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(String(fetchMock.mock.calls[0][0])).toContain("/auth/me");
    });

  it("forwards with the service token when the gateway validates the cookie", async () => {
    token = "user-token";
    const fetchMock = stubGateway(me(true));
    vi.stubGlobal("fetch", fetchMock);
    const res = await GET(req("GET"), ctx);
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // The mock's calls carry only the URL argument; cast each to a fetch(url, init) pair.
    const calls = fetchMock.mock.calls as unknown as Array<[RequestInfo | URL, RequestInit | undefined]>;
    const [meUrl, meInit] = calls[0];
    expect(String(meUrl)).toContain("/auth/me");
    expect((meInit ?? {}).headers).toEqual({ "X-API-Key": "user-token" });

    const [agentUrl, agentInit] = calls[1];
    expect(String(agentUrl)).toBe("http://agent-api.test/api/workspaces");
    // The agent API sees the service credential only, never the user's token.
    expect((agentInit ?? {}).headers).toEqual({ "Content-Type": "application/json", "X-API-Key": "svc-token" });
  });
});
