/**
 * @file 著者プロフィールアイコン取得サービスの単体テスト。
 */
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { mswServer } from "../../../test-fakes/msw/server";
import { InstagramGraphApiError } from "./internal/meta-api-client";
import {
  AUTHOR_AVATAR_AUTH_EXPIRED_MESSAGE,
  AUTHOR_AVATAR_FETCH_FAILED_MESSAGE,
  fetchAuthorAvatarBinary,
} from "./profile-service";

/** テスト用のダミー PNG バイナリ */
const SAMPLE_AVATAR_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * PNG バイナリを返す MSW レスポンスを生成する。
 */
function createAvatarResponse(): Response {
  const copy = Uint8Array.from(SAMPLE_AVATAR_BYTES);
  return HttpResponse.arrayBuffer(copy.buffer, {
    status: 200,
    headers: { "content-type": "image/png" },
  });
}

describe("著者プロフィールアイコン取得サービス (fetchAuthorAvatarBinary)", () => {
  it("profile_picture_url が返却された場合に CDN からアイコンバイナリを取得すること", async () => {
    mswServer.use(
      http.get("https://graph.instagram.com/me", () =>
        HttpResponse.json({
          id: "17841400000001",
          username: "creator",
          profile_picture_url: "https://cdn.example.com/avatar.png",
        }),
      ),
      http.get("https://cdn.example.com/avatar.png", () => createAvatarResponse()),
    );

    const result = await fetchAuthorAvatarBinary("test-token", {
      retries: 1,
      minRetryDelayMs: 0,
      maxRetryDelayMs: 0,
      randomizeRetry: false,
    });

    expect(result).toEqual(SAMPLE_AVATAR_BYTES);
  });

  it.each([
    { label: "profile_picture_url が未設定", payload: { id: "1", username: "no_icon" } },
    {
      label: "profile_picture_url が空文字",
      payload: { id: "1", username: "no_icon", profile_picture_url: "" },
    },
    {
      label: "profile_picture_url が空白のみ",
      payload: { id: "1", username: "no_icon", profile_picture_url: "   " },
    },
  ])("$label の場合は null を返してアイコンなしで続行すること", async ({ payload }) => {
    let requestCount = 0;
    mswServer.use(
      http.get("https://graph.instagram.com/me", () => {
        requestCount += 1;
        return HttpResponse.json(payload);
      }),
    );

    const result = await fetchAuthorAvatarBinary("test-token", {
      retries: 0,
      minRetryDelayMs: 0,
    });

    expect(result).toBeNull();
    expect(requestCount).toBe(1);
  });

  it("CDN 取得が一時的な 503 後に回復した場合はリトライしてバイナリを返すこと", async () => {
    let cdnAttempt = 0;
    mswServer.use(
      http.get("https://graph.instagram.com/me", () =>
        HttpResponse.json({
          id: "1",
          username: "creator",
          profile_picture_url: "https://cdn.example.com/avatar.png",
        }),
      ),
      http.get("https://cdn.example.com/avatar.png", () => {
        cdnAttempt += 1;
        if (cdnAttempt === 1) {
          return HttpResponse.text("temporary error", { status: 503 });
        }
        return createAvatarResponse();
      }),
    );

    const result = await fetchAuthorAvatarBinary("test-token", {
      retries: 1,
      minRetryDelayMs: 0,
      maxRetryDelayMs: 0,
      randomizeRetry: false,
    });

    expect(result).toEqual(SAMPLE_AVATAR_BYTES);
  });

  it("認証失効エラー（Meta code 190）時は再ログイン案内メッセージ付き auth エラーを送出すること", async () => {
    mswServer.use(
      http.get("https://graph.instagram.com/me", () =>
        HttpResponse.json(
          {
            error: {
              message: "Invalid OAuth access token.",
              type: "OAuthException",
              code: 190,
              fbtrace_id: "trace-auth-1",
            },
          },
          { status: 400 },
        ),
      ),
    );

    const error = await fetchAuthorAvatarBinary("expired-token", {
      retries: 0,
      minRetryDelayMs: 0,
    }).catch((err: unknown) => err);

    expect(error).toBeInstanceOf(InstagramGraphApiError);
    expect(error).toMatchObject({
      kind: "auth",
      recommendedHttpStatus: 401,
      message: AUTHOR_AVATAR_AUTH_EXPIRED_MESSAGE,
      fbtraceId: "trace-auth-1",
    });
  });

  it("CDN 取得がリトライ上限を超えて失敗した場合は入力保持・再試行案内エラーを送出すること", async () => {
    mswServer.use(
      http.get("https://graph.instagram.com/me", () =>
        HttpResponse.json({
          id: "1",
          username: "creator",
          profile_picture_url: "https://cdn.example.com/avatar.png",
        }),
      ),
      http.get("https://cdn.example.com/avatar.png", () =>
        HttpResponse.text("bad gateway", { status: 502 }),
      ),
    );

    const error = await fetchAuthorAvatarBinary("test-token", {
      retries: 1,
      minRetryDelayMs: 0,
      maxRetryDelayMs: 0,
      randomizeRetry: false,
    }).catch((err: unknown) => err);

    expect(error).toBeInstanceOf(InstagramGraphApiError);
    expect(error).toMatchObject({
      kind: "upstream",
      recommendedHttpStatus: 502,
      message: AUTHOR_AVATAR_FETCH_FAILED_MESSAGE,
    });
  });
});
