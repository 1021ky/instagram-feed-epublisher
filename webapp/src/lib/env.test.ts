import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONTACT_FORM_URL,
  DEFAULT_INSTAGRAM_OAUTH_AUTHORIZE_URL,
  DEFAULT_INSTAGRAM_OAUTH_TOKEN_URL,
  DEFAULT_META_GRAPH_API_BASE_URL,
  getAuthEnv,
  getLoggerEnv,
  getMetaApiEnv,
  getPublicEnv,
  validateProductionEnv,
} from "@/lib/env";

describe("環境変数 Zod v4 バリデーション (env)", () => {
  it.each([
    { label: "未設定", value: undefined },
    { label: "空文字", value: "" },
    { label: "空白のみ", value: "   " },
    { label: "スラッシュのみ", value: "  ///  " },
  ])(
    "Meta Graph API ベース URL が $label のときデフォルトへフォールバックすること",
    ({ value }) => {
      expect(getMetaApiEnv({ META_GRAPH_API_BASE_URL: value })).toEqual({
        baseUrl: DEFAULT_META_GRAPH_API_BASE_URL,
      });
    },
  );

  it("Meta Graph API ベース URL の前後空白と末尾スラッシュを正規化すること", () => {
    expect(
      getMetaApiEnv({ META_GRAPH_API_BASE_URL: "  http://127.0.0.1:4010/v21.0///  " }),
    ).toEqual({
      baseUrl: "http://127.0.0.1:4010/v21.0",
    });
  });

  it.each([
    {
      label: "META_GRAPH_API_BASE_URL",
      run: () => getMetaApiEnv({ META_GRAPH_API_BASE_URL: "not-a-valid-url" }),
    },
    {
      label: "INSTAGRAM_OAUTH_AUTHORIZE_URL",
      run: () => getAuthEnv({ INSTAGRAM_OAUTH_AUTHORIZE_URL: "invalid-url" }),
    },
    {
      label: "NEXT_PUBLIC_CONTACT_FORM_URL",
      run: () => getPublicEnv({ NEXT_PUBLIC_CONTACT_FORM_URL: "invalid-url" }),
    },
    {
      label: "NEXT_PUBLIC_CONTACT_FORM_URL (javascript スキーム)",
      run: () => getPublicEnv({ NEXT_PUBLIC_CONTACT_FORM_URL: "javascript:alert(1)" }),
    },
    {
      label: "META_GRAPH_API_BASE_URL (ftp スキーム)",
      run: () => getMetaApiEnv({ META_GRAPH_API_BASE_URL: "ftp://example.com" }),
    },
    {
      label: "BETTER_AUTH_URL (本番検証で javascript スキーム)",
      run: () =>
        validateProductionEnv({
          BETTER_AUTH_SECRET: "secret",
          BETTER_AUTH_URL: "javascript:alert(1)",
          INSTAGRAM_CLIENT_ID: "id",
          INSTAGRAM_CLIENT_SECRET: "client-secret",
        }),
    },
  ])("不正な URL ($label) が指定された場合に検証エラーを送出すること", ({ run }) => {
    expect(run).toThrow();
  });

  it("認証環境変数のデフォルト解決とカスタム URL 正規化が行われること", () => {
    expect(getAuthEnv({})).toEqual({
      betterAuthSecret: undefined,
      betterAuthUrl: undefined,
      instagramClientId: "",
      instagramClientSecret: "",
      instagramOAuthAuthorizeUrl: DEFAULT_INSTAGRAM_OAUTH_AUTHORIZE_URL,
      instagramOAuthTokenUrl: DEFAULT_INSTAGRAM_OAUTH_TOKEN_URL,
    });

    expect(
      getAuthEnv({
        BETTER_AUTH_SECRET: "secret-123",
        BETTER_AUTH_URL: "https://example.com/",
        INSTAGRAM_CLIENT_ID: "client-id",
        INSTAGRAM_CLIENT_SECRET: "client-secret",
        INSTAGRAM_OAUTH_AUTHORIZE_URL: "http://127.0.0.1:4010/oauth/authorize///",
        INSTAGRAM_OAUTH_TOKEN_URL: "http://127.0.0.1:4010/oauth/access_token/",
      }),
    ).toEqual({
      betterAuthSecret: "secret-123",
      betterAuthUrl: "https://example.com",
      instagramClientId: "client-id",
      instagramClientSecret: "client-secret",
      instagramOAuthAuthorizeUrl: "http://127.0.0.1:4010/oauth/authorize",
      instagramOAuthTokenUrl: "http://127.0.0.1:4010/oauth/access_token",
    });
  });

  it.each([
    {
      label: "テスト環境かつ未指定 -> fatal",
      env: { NODE_ENV: "test" },
      expected: { isTest: true, isDevelopment: true, logLevel: "fatal" },
    },
    {
      label: "本番環境かつ未指定 -> info",
      env: { NODE_ENV: "production" },
      expected: { isTest: false, isDevelopment: false, logLevel: "info" },
    },
    {
      label: "開発環境かつ debug 明示",
      env: { NODE_ENV: "development", LOG_LEVEL: "debug" },
      expected: { isTest: false, isDevelopment: true, logLevel: "debug" },
    },
  ])("ロガー環境変数の解決: $label", ({ env, expected }) => {
    expect(getLoggerEnv(env)).toEqual(expected);
  });

  it("不正な LOG_LEVEL が指定された場合に検証エラーを送出すること", () => {
    expect(() => getLoggerEnv({ LOG_LEVEL: "verbose" })).toThrow();
  });

  it("公開環境変数のフォールバックとカスタム URL 指定を解決できること", () => {
    expect(getPublicEnv({})).toEqual({ contactFormUrl: DEFAULT_CONTACT_FORM_URL });
    expect(
      getPublicEnv({ NEXT_PUBLIC_CONTACT_FORM_URL: "https://forms.example.com/contact/" }),
    ).toEqual({
      contactFormUrl: "https://forms.example.com/contact",
    });
  });

  it("本番必須環境変数検証 (validateProductionEnv) が正常値を通し欠落値を拒否すること", () => {
    expect(
      validateProductionEnv({
        BETTER_AUTH_SECRET: "secret",
        BETTER_AUTH_URL: "https://feedstobook.ksanchu.page",
        INSTAGRAM_CLIENT_ID: "id",
        INSTAGRAM_CLIENT_SECRET: "client-secret",
      }),
    ).toEqual({
      BETTER_AUTH_SECRET: "secret",
      BETTER_AUTH_URL: "https://feedstobook.ksanchu.page",
      INSTAGRAM_CLIENT_ID: "id",
      INSTAGRAM_CLIENT_SECRET: "client-secret",
    });

    expect(() => validateProductionEnv({})).toThrow();
  });
});
