/**
 * @file Unit tests for Instagram OAuth endpoint URL resolution (`better-auth.ts`).
 */
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

const originalAuthEnv = vi.hoisted(() => {
  const original = {
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    INSTAGRAM_CLIENT_ID: process.env.INSTAGRAM_CLIENT_ID,
    INSTAGRAM_CLIENT_SECRET: process.env.INSTAGRAM_CLIENT_SECRET,
  };
  process.env.BETTER_AUTH_SECRET = "test-better-auth-secret";
  process.env.BETTER_AUTH_URL = "https://127.0.0.1:3000";
  process.env.INSTAGRAM_CLIENT_ID = "test-instagram-client-id";
  process.env.INSTAGRAM_CLIENT_SECRET = "test-instagram-client-secret";
  return original;
});

import {
  DEFAULT_INSTAGRAM_OAUTH_AUTHORIZE_URL,
  DEFAULT_INSTAGRAM_OAUTH_TOKEN_URL,
  auth,
  exchangeInstagramToken,
  getInstagramUserInfo,
  resolveInstagramOAuthUrls,
} from "./better-auth";

const originalAuthorizeEnv = process.env.INSTAGRAM_OAUTH_AUTHORIZE_URL;
const originalTokenEnv = process.env.INSTAGRAM_OAUTH_TOKEN_URL;

afterEach(() => {
  if (originalAuthorizeEnv === undefined) {
    delete process.env.INSTAGRAM_OAUTH_AUTHORIZE_URL;
  } else {
    process.env.INSTAGRAM_OAUTH_AUTHORIZE_URL = originalAuthorizeEnv;
  }

  if (originalTokenEnv === undefined) {
    delete process.env.INSTAGRAM_OAUTH_TOKEN_URL;
  } else {
    process.env.INSTAGRAM_OAUTH_TOKEN_URL = originalTokenEnv;
  }
});

afterAll(() => {
  for (const [key, value] of Object.entries(originalAuthEnv)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

describe("Instagram OAuth エンドポイント URL 解決 (resolveInstagramOAuthUrls)", () => {
  it.each([
    { label: "未定義 (undefined)", value: undefined },
    { label: "空文字", value: "" },
    { label: "空白のみ", value: "   " },
    { label: "スラッシュのみ", value: "///" },
  ])(
    "環境変数が $label の場合、認可・トークン交換ともに本番デフォルト URL へフォールバックする",
    ({ value }) => {
      if (value === undefined) {
        delete process.env.INSTAGRAM_OAUTH_AUTHORIZE_URL;
        delete process.env.INSTAGRAM_OAUTH_TOKEN_URL;
      } else {
        process.env.INSTAGRAM_OAUTH_AUTHORIZE_URL = value;
        process.env.INSTAGRAM_OAUTH_TOKEN_URL = value;
      }

      expect(resolveInstagramOAuthUrls()).toEqual({
        authorizeUrl: DEFAULT_INSTAGRAM_OAUTH_AUTHORIZE_URL,
        tokenUrl: DEFAULT_INSTAGRAM_OAUTH_TOKEN_URL,
      });
    },
  );

  it("カスタム URL（前後空白・末尾スラッシュあり）が指定された場合に正規化して返す", () => {
    process.env.INSTAGRAM_OAUTH_AUTHORIZE_URL = "  http://127.0.0.1:4010/oauth/authorize///  ";
    process.env.INSTAGRAM_OAUTH_TOKEN_URL = "http://127.0.0.1:4010/oauth/access_token/";

    expect(resolveInstagramOAuthUrls()).toEqual({
      authorizeUrl: "http://127.0.0.1:4010/oauth/authorize",
      tokenUrl: "http://127.0.0.1:4010/oauth/access_token",
    });
  });

  it("片方の環境変数のみ指定された場合、未指定側は本番デフォルト URL を維持する", () => {
    process.env.INSTAGRAM_OAUTH_AUTHORIZE_URL = "http://127.0.0.1:4010/oauth/authorize";
    delete process.env.INSTAGRAM_OAUTH_TOKEN_URL;

    expect(resolveInstagramOAuthUrls()).toEqual({
      authorizeUrl: "http://127.0.0.1:4010/oauth/authorize",
      tokenUrl: DEFAULT_INSTAGRAM_OAUTH_TOKEN_URL,
    });
  });
});

describe("Instagram OAuth トークン交換・プロファイル取得 (exchangeInstagramToken & getInstagramUserInfo)", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("認可コードから長期アクセストークンとプロファイル情報を取得してトークン結果を返すこと", async () => {
    const fetchMock = vi.fn().mockImplementation((urlInput: string) => {
      const url = String(urlInput);
      if (url.includes("/oauth/access_token")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            access_token: "short_token_123",
            user_id: "user_123",
            expires_in: 3600,
          }),
        } as Response);
      }
      if (url.includes("/access_token")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            access_token: "long_token_456",
            expires_in: 5184000,
          }),
        } as Response);
      }
      if (url.includes("/me")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            id: "1784140001",
            username: "fast_user",
          }),
        } as Response);
      }
      return Promise.reject(new Error(`Unexpected url: ${url}`));
    });

    globalThis.fetch = fetchMock;

    const result = await exchangeInstagramToken({
      code: "code_abc",
      redirectURI: "https://127.0.0.1:3000/api/auth/callback/instagram",
      codeVerifier: "pkce_verifier_123",
    });

    expect(result.accessToken).toBe("long_token_456");
    expect(result.raw).toEqual(
      expect.objectContaining({
        profile: {
          id: "1784140001",
          username: "fast_user",
        },
      }),
    );
    const shortTokenRequest = fetchMock.mock.calls[0] as [string, RequestInit];
    const shortTokenRawBody = shortTokenRequest[1].body;
    const shortTokenBody = new URLSearchParams(
      typeof shortTokenRawBody === "string"
        ? shortTokenRawBody
        : shortTokenRawBody instanceof URLSearchParams
          ? shortTokenRawBody
          : "",
    );
    expect(shortTokenBody.get("code_verifier")).toBe("pkce_verifier_123");
    // 短期トークンPOSTおよび長期トークン・ユーザー情報GETが行われること
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("getInstagramUserInfo は事前に profile が存在する場合、追加 fetch なしで即座に返却すること", async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock;

    const userInfo = await getInstagramUserInfo({
      accessToken: "long_token_456",
      raw: {
        profile: {
          id: "1784140001",
          username: "fast_user",
        },
      },
    });

    expect(userInfo).toEqual({
      id: "1784140001",
      name: "fast_user",
      email: "fast_user@instagram.local",
      emailVerified: false,
      image: undefined,
    });
    // fetch が一切呼ばれていないこと（0ms）
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("getInstagramUserInfo は profile が未取得の場合、フォールバックとして /me を fetch すること", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        id: "1784140002",
        username: "fallback_user",
      }),
    });
    globalThis.fetch = fetchMock;

    const userInfo = await getInstagramUserInfo({
      accessToken: "long_token_789",
    });

    expect(userInfo).toEqual({
      id: "1784140002",
      name: "fallback_user",
      email: "fallback_user@instagram.local",
      emailVerified: false,
      image: undefined,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("通常ログイン時の Instagram OAuth 認可 URL 生成の振る舞い", () => {
  it("通常ログインでは force_authentication や force_reauth を付与せず認可 URL を生成すること", async () => {
    const response = await auth.handler(
      new Request("https://127.0.0.1:3000/api/auth/sign-in/social", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://127.0.0.1:3000",
        },
        body: JSON.stringify({
          provider: "instagram",
          callbackURL: "/?scroll=filters",
        }),
      }),
    );

    expect(response.status).toBe(200);
    const payload = (await response.json()) as { url?: string; redirect?: boolean };
    expect(payload.redirect).toBe(true);
    expect(payload.url).toBeDefined();

    const authorizeUrl = new URL(payload.url as string);
    expect(`${authorizeUrl.origin}${authorizeUrl.pathname}`).toBe(
      DEFAULT_INSTAGRAM_OAUTH_AUTHORIZE_URL,
    );
    expect(authorizeUrl.searchParams.has("force_authentication")).toBe(false);
    expect(authorizeUrl.searchParams.has("force_reauth")).toBe(false);
    expect(authorizeUrl.searchParams.get("enable_fb_login")).toBe("0");
    expect(authorizeUrl.searchParams.get("scope")).toContain("instagram_business_basic");
    expect(authorizeUrl.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authorizeUrl.searchParams.get("code_challenge")).toBeTruthy();
    expect(authorizeUrl.searchParams.get("redirect_uri")).toMatch(
      /\/api\/auth\/callback\/instagram$/,
    );
  });
});
