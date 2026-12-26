/**
 * @file Instagram `/me` プロフィール取得クライアントの単体テスト。
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { AUTHOR_PROFILE_FIELDS, fetchGraphProfile } from "./profile-client";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("Instagram プロフィール取得クライアント (fetchGraphProfile)", () => {
  it("指定フィールド付きで /me を呼び出しプロフィール情報を返すこと", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: "17841400000001",
          username: "creator",
          profile_picture_url: "https://cdn.example.com/avatar.jpg",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    globalThis.fetch = fetchMock;

    const profile = await fetchGraphProfile("test-token", {
      retries: 0,
      minRetryDelayMs: 0,
    });

    expect(profile).toEqual({
      id: "17841400000001",
      username: "creator",
      profile_picture_url: "https://cdn.example.com/avatar.jpg",
    });
    const calledUrl = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(calledUrl.pathname).toBe("/me");
    expect(calledUrl.searchParams.get("fields")).toBe(AUTHOR_PROFILE_FIELDS);
    expect(calledUrl.searchParams.get("access_token")).toBe("test-token");
  });
});
