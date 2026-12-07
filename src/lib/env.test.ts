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
      label: "テスト環境かつ未指定 -> silent かつ抑止有効",
      env: { NODE_ENV: "test" },
      expected: {
        isTest: true,
        isProduction: false,
        isDevelopment: false,
        isSilent: true,
        logLevel: "silent",
      },
    },
    {
      label: "本番環境かつ未指定 -> info",
      env: { NODE_ENV: "production" },
      expected: {
        isTest: false,
        isProduction: true,
        isDevelopment: false,
        isSilent: false,
        logLevel: "info",
      },
    },
    {
      label: "開発環境かつ debug 明示",
      env: { NODE_ENV: "development", LOG_LEVEL: "debug" },
      expected: {
        isTest: false,
        isProduction: false,
        isDevelopment: true,
        isSilent: false,
        logLevel: "debug",
      },
    },
    {
      label: "開発環境かつ LOG_LEVEL=silent -> E2E 等での完全抑止",
      env: { NODE_ENV: "development", LOG_LEVEL: "  SILENT  " },
      expected: {
        isTest: false,
        isProduction: false,
        isDevelopment: true,
        isSilent: true,
        logLevel: "silent",
      },
    },
    {
      label: "本番環境かつ LOG_LEVEL=silent -> 抑止有効",
      env: { NODE_ENV: "production", LOG_LEVEL: "silent" },
      expected: {
        isTest: false,
        isProduction: true,
        isDevelopment: false,
        isSilent: true,
        logLevel: "silent",
      },
    },
  ])("ロガー環境変数の解決: $label", ({ env, expected }) => {
    expect(getLoggerEnv(env)).toEqual(expected);
  });

  it.each([
    { label: "サーバー LOG_LEVEL の未対応値", run: () => getLoggerEnv({ LOG_LEVEL: "verbose" }) },
    {
      label: "クライアント NEXT_PUBLIC_LOG_LEVEL の未対応値",
      run: () => getPublicEnv({ NEXT_PUBLIC_LOG_LEVEL: "warning" }),
    },
  ])("不正なログレベル ($label) が指定された場合に検証エラーを送出すること", ({ run }) => {
    expect(run).toThrow();
  });

  it.each([
    {
      label: "未設定環境 -> デフォルト URL と debug",
      env: {},
      expected: { contactFormUrl: DEFAULT_CONTACT_FORM_URL, logLevel: "debug" },
    },
    {
      label: "本番環境かつ未指定 -> デフォルト warn",
      env: { NODE_ENV: "production" },
      expected: { contactFormUrl: DEFAULT_CONTACT_FORM_URL, logLevel: "warn" },
    },
    {
      label: "開発環境かつ未指定 -> デフォルト debug",
      env: { NODE_ENV: "development" },
      expected: { contactFormUrl: DEFAULT_CONTACT_FORM_URL, logLevel: "debug" },
    },
    {
      label: "テスト環境かつ未指定 -> デフォルト silent",
      env: { NODE_ENV: "test" },
      expected: { contactFormUrl: DEFAULT_CONTACT_FORM_URL, logLevel: "silent" },
    },
    {
      label: "本番環境かつ NEXT_PUBLIC_LOG_LEVEL=info 明示上書き",
      env: { NODE_ENV: "production", NEXT_PUBLIC_LOG_LEVEL: "  INFO " },
      expected: { contactFormUrl: DEFAULT_CONTACT_FORM_URL, logLevel: "info" },
    },
    {
      label: "開発環境かつ NEXT_PUBLIC_LOG_LEVEL=silent 明示上書き (E2E 抑止)",
      env: { NODE_ENV: "development", NEXT_PUBLIC_LOG_LEVEL: "silent" },
      expected: { contactFormUrl: DEFAULT_CONTACT_FORM_URL, logLevel: "silent" },
    },
    {
      label: "カスタム問い合わせ URL の末尾スラッシュ正規化と error レベル指定",
      env: {
        NODE_ENV: "production",
        NEXT_PUBLIC_CONTACT_FORM_URL: "https://forms.example.com/contact/",
        NEXT_PUBLIC_LOG_LEVEL: "error",
      },
      expected: { contactFormUrl: "https://forms.example.com/contact", logLevel: "error" },
    },
  ])("公開環境変数の解決: $label", ({ env, expected }) => {
    expect(getPublicEnv(env)).toEqual(expected);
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
