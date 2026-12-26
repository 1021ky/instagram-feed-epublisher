/**
 * @file Unit tests for Instagram OAuth client helpers (`auth-client.ts`).
 */
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mswServer } from "../../test-fakes/msw/server";

describe("Instagram クライアントログインヘルパー (signInWithInstagram)", () => {
  afterEach(() => {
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

    const capturedRequests: Array<{ url: string; method: string; body: unknown }> = [];
    mswServer.use(
      http.post(/\/api\/auth\/sign-in\/social$/, async ({ request }) => {
        capturedRequests.push({
          url: request.url,
          method: request.method,
          body: await request.json(),
        });
        return HttpResponse.json({
          url: "https://www.instagram.com/oauth/authorize",
          redirect: false,
        });
      }),
    );

    const { signInWithInstagram } = await import("./auth-client");
    await signInWithInstagram();

    expect(capturedRequests).toHaveLength(1);
    const parsed = new URL(capturedRequests[0].url);
    expect(`${parsed.pathname}${parsed.search}`).toBe("/api/auth/sign-in/social");
    expect(capturedRequests[0].method).toBe("POST");
    expect(capturedRequests[0].body).toEqual({
      provider: "instagram",
      callbackURL: "/?scroll=filters",
    });
  });
});
