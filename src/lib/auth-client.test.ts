/**
 * @file Unit tests for Instagram OAuth client helpers (`auth-client.ts`).
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const originalFetch = globalThis.fetch;

describe("Instagram クライアントログインヘルパー (signInWithInstagram)", () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.unstubAllGlobals();
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("通常ログイン時に social provider API で Instagram OAuth リクエストを送信すること", async () => {
    vi.stubGlobal("window", {
      location: {
        origin: "https://127.0.0.1:3000",
        href: "https://127.0.0.1:3000/",
      },
    });
    vi.resetModules();

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ url: "https://www.instagram.com/oauth/authorize", redirect: false }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );
    globalThis.fetch = fetchMock;

    const { signInWithInstagram } = await import("./auth-client");
    await signInWithInstagram();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    const parsed = new URL(calledUrl);
    expect(`${parsed.pathname}${parsed.search}`).toBe("/api/auth/sign-in/social");
    expect(calledInit.method).toBe("POST");
    expect(typeof calledInit.body).toBe("string");
    expect(JSON.parse(typeof calledInit.body === "string" ? calledInit.body : "")).toEqual({
      provider: "instagram",
      callbackURL: "/?scroll=filters",
    });
  });
});
