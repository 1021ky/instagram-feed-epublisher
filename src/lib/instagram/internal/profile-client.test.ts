/**
 * @file Instagram `/me` プロフィール取得クライアントの単体テスト。
 */
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { mswServer } from "../../../../test-fakes/msw/server";
import { AUTHOR_PROFILE_FIELDS, fetchGraphProfile } from "./profile-client";

describe("Instagram プロフィール取得クライアント (fetchGraphProfile)", () => {
  it("指定フィールド付きで /me を呼び出しプロフィール情報を返すこと", async () => {
    let capturedUrl = "";
    mswServer.use(
      http.get("https://graph.instagram.com/me", ({ request }) => {
        capturedUrl = request.url;
        return HttpResponse.json({
          id: "17841400000001",
          username: "creator",
          profile_picture_url: "https://cdn.example.com/avatar.jpg",
        });
      }),
    );

    const profile = await fetchGraphProfile("test-token", {
      retries: 0,
      minRetryDelayMs: 0,
    });

    expect(profile).toEqual({
      id: "17841400000001",
      username: "creator",
      profile_picture_url: "https://cdn.example.com/avatar.jpg",
    });
    const calledUrl = new URL(capturedUrl);
    expect(calledUrl.pathname).toBe("/me");
    expect(calledUrl.searchParams.get("fields")).toBe(AUTHOR_PROFILE_FIELDS);
    expect(calledUrl.searchParams.get("access_token")).toBe("test-token");
  });
});
