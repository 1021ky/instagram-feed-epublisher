/**
 * @file 著者プロフィールアイコン取得サービスの単体テスト。
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { InstagramGraphApiError } from "./internal/meta-api-client";
import {
  AUTHOR_AVATAR_AUTH_EXPIRED_MESSAGE,
  AUTHOR_AVATAR_FETCH_FAILED_MESSAGE,
  fetchAuthorAvatarBinary,
} from "./profile-service";

const originalFetch = globalThis.fetch;

/** テスト用のダミー PNG バイナリ */
const SAMPLE_AVATAR_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("著者プロフィールアイコン取得サービス (fetchAuthorAvatarBinary)", () => {
  it("profile_picture_url が返却された場合に CDN からアイコンバイナリを取得すること", async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "17841400000001",
            username: "creator",
            profile_picture_url: "https://cdn.example.com/avatar.png",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(SAMPLE_AVATAR_BYTES, {
          status: 200,
          headers: { "content-type": "image/png" },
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
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    globalThis.fetch = fetchMock;

    const result = await fetchAuthorAvatarBinary("test-token", {
      retries: 0,
      minRetryDelayMs: 0,
    });

    expect(result).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("CDN 取得が一時的な 503 後に回復した場合はリトライしてバイナリを返すこと", async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "1",
            username: "creator",
            profile_picture_url: "https://cdn.example.com/avatar.png",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(new Response("temporary error", { status: 503 }))
      .mockResolvedValueOnce(
        new Response(SAMPLE_AVATAR_BYTES, {
          status: 200,
          headers: { "content-type": "image/png" },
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
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            message: "Invalid OAuth access token.",
            type: "OAuthException",
            code: 190,
            fbtrace_id: "trace-auth-1",
          },
        }),
        { status: 400, headers: { "content-type": "application/json" } },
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
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "1",
            username: "creator",
            profile_picture_url: "https://cdn.example.com/avatar.png",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValue(new Response("bad gateway", { status: 502 }));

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
