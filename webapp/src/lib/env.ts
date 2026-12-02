/**
 * @file 実行時環境変数の Zod v4 バリデーションおよび遅延評価アクセサ。
 */
import { z } from "zod";

/** 本番 Meta (Instagram) Graph API のデフォルトベース URL */
export const DEFAULT_META_GRAPH_API_BASE_URL = "https://graph.instagram.com";
/** Instagram OAuth 認可エンドポイントのデフォルト URL */
export const DEFAULT_INSTAGRAM_OAUTH_AUTHORIZE_URL = "https://www.instagram.com/oauth/authorize";
/** Instagram OAuth トークン交換エンドポイントのデフォルト URL */
export const DEFAULT_INSTAGRAM_OAUTH_TOKEN_URL = "https://api.instagram.com/oauth/access_token";
/** お問い合わせフォーム未設定時のフォールバック URL */
export const DEFAULT_CONTACT_FORM_URL =
  "https://github.com/1021ky/instagram-feed-epublisher/issues";

const LOG_LEVELS = ["trace", "debug", "info", "warning", "error", "fatal", "silent"] as const;

/**
 * サポートされるサーバーログレベル種別。
 */
export type EnvLogLevel = (typeof LOG_LEVELS)[number];

const CLIENT_LOG_LEVELS = ["debug", "info", "warn", "error", "silent"] as const;

/**
 * サポートされるクライアントログレベル種別。
 */
export type ClientLogLevel = (typeof CLIENT_LOG_LEVELS)[number];

/**
 * 空文字・空白・スラッシュのみを `undefined` へ正規化し、指定時は有効な HTTP(S) URL を検証するスキーマ。
 */
const OptionalNormalizedUrlSchema = z.preprocess(
  (raw) => {
    if (typeof raw !== "string") {
      return undefined;
    }
    const normalized = raw.trim().replace(/\/+$/, "");
    return normalized.length > 0 ? normalized : undefined;
  },
  z.url({ protocol: /^https?$/ }).optional(),
);

const OptionalNonEmptyStringSchema = z.preprocess((raw) => {
  if (typeof raw !== "string") {
    return undefined;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}, z.string().min(1).optional());

const OptionalLogLevelSchema = z.preprocess((raw) => {
  if (typeof raw !== "string") {
    return undefined;
  }
  const trimmed = raw.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : undefined;
}, z.enum(LOG_LEVELS).optional());

const OptionalClientLogLevelSchema = z.preprocess((raw) => {
  if (typeof raw !== "string") {
    return undefined;
  }
  const trimmed = raw.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : undefined;
}, z.enum(CLIENT_LOG_LEVELS).optional());

const AuthEnvSchema = z.object({
  BETTER_AUTH_SECRET: OptionalNonEmptyStringSchema,
  BETTER_AUTH_URL: OptionalNormalizedUrlSchema,
  INSTAGRAM_CLIENT_ID: OptionalNonEmptyStringSchema,
  INSTAGRAM_CLIENT_SECRET: OptionalNonEmptyStringSchema,
  INSTAGRAM_OAUTH_AUTHORIZE_URL: OptionalNormalizedUrlSchema,
  INSTAGRAM_OAUTH_TOKEN_URL: OptionalNormalizedUrlSchema,
});

const MetaApiEnvSchema = z.object({
  META_GRAPH_API_BASE_URL: OptionalNormalizedUrlSchema,
});

const LoggerEnvSchema = z.object({
  NODE_ENV: OptionalNonEmptyStringSchema,
  LOG_LEVEL: OptionalLogLevelSchema,
});

const PublicEnvSchema = z.object({
  NEXT_PUBLIC_CONTACT_FORM_URL: OptionalNormalizedUrlSchema,
  NEXT_PUBLIC_LOG_LEVEL: OptionalClientLogLevelSchema,
  NODE_ENV: OptionalNonEmptyStringSchema,
});

const ProductionRequiredAuthEnvSchema = z.object({
  BETTER_AUTH_SECRET: z.string().trim().min(1, "BETTER_AUTH_SECRET は本番環境で必須です"),
  BETTER_AUTH_URL: z.url({
    protocol: /^https?$/,
    error: "BETTER_AUTH_URL は有効な HTTP(S) URL で指定してください",
  }),
  INSTAGRAM_CLIENT_ID: z.string().trim().min(1, "INSTAGRAM_CLIENT_ID は本番環境で必須です"),
  INSTAGRAM_CLIENT_SECRET: z.string().trim().min(1, "INSTAGRAM_CLIENT_SECRET は本番環境で必須です"),
});

/**
 * 認証・OAuth 関連の環境変数を検証・正規化して返す。
 */
export function getAuthEnv(source: Record<string, string | undefined> = process.env) {
  const parsed = AuthEnvSchema.parse(source);
  return {
    betterAuthSecret: parsed.BETTER_AUTH_SECRET,
    betterAuthUrl: parsed.BETTER_AUTH_URL,
    instagramClientId: parsed.INSTAGRAM_CLIENT_ID ?? "",
    instagramClientSecret: parsed.INSTAGRAM_CLIENT_SECRET ?? "",
    instagramOAuthAuthorizeUrl:
      parsed.INSTAGRAM_OAUTH_AUTHORIZE_URL ?? DEFAULT_INSTAGRAM_OAUTH_AUTHORIZE_URL,
    instagramOAuthTokenUrl: parsed.INSTAGRAM_OAUTH_TOKEN_URL ?? DEFAULT_INSTAGRAM_OAUTH_TOKEN_URL,
  };
}

/**
 * Meta Graph API 関連の環境変数を検証・正規化して返す。
 */
export function getMetaApiEnv(source: Record<string, string | undefined> = process.env) {
  const parsed = MetaApiEnvSchema.parse(source);
  return {
    baseUrl: parsed.META_GRAPH_API_BASE_URL ?? DEFAULT_META_GRAPH_API_BASE_URL,
  };
}

/**
 * ロガー設定関連の環境変数を検証・正規化して返す。
 * `NODE_ENV=test` または `LOG_LEVEL=silent` の場合は `isSilent: true` となる。
 */
export function getLoggerEnv(source: Record<string, string | undefined> = process.env) {
  const parsed = LoggerEnvSchema.parse(source);
  const isTest = parsed.NODE_ENV === "test";
  const isProduction = parsed.NODE_ENV === "production";
  const isDevelopment = !isProduction && !isTest;
  const logLevel: EnvLogLevel = parsed.LOG_LEVEL ?? (isTest ? "silent" : "info");
  const isSilent = isTest || logLevel === "silent";
  return {
    isTest,
    isProduction,
    isDevelopment,
    isSilent,
    logLevel,
  };
}

/**
 * クライアント公開環境変数を検証・正規化して返す。
 * Next.js のビルド時静的置換が確実に機能するよう `process.env.NEXT_PUBLIC_*` および `process.env.NODE_ENV` を明示参照する。
 */
export function getPublicEnv(
  source: Record<string, string | undefined> = {
    NEXT_PUBLIC_CONTACT_FORM_URL: process.env.NEXT_PUBLIC_CONTACT_FORM_URL,
    NEXT_PUBLIC_LOG_LEVEL: process.env.NEXT_PUBLIC_LOG_LEVEL,
    NODE_ENV: process.env.NODE_ENV,
  },
) {
  const parsed = PublicEnvSchema.parse(source);
  const defaultLogLevel: ClientLogLevel =
    parsed.NODE_ENV === "test" ? "silent" : parsed.NODE_ENV === "production" ? "warn" : "debug";
  return {
    contactFormUrl: parsed.NEXT_PUBLIC_CONTACT_FORM_URL ?? DEFAULT_CONTACT_FORM_URL,
    logLevel: parsed.NEXT_PUBLIC_LOG_LEVEL ?? defaultLogLevel,
  };
}

/**
 * 本番稼働時に必須となる認証系環境変数の欠落・形式不正を厳格に検証する。
 */
export function validateProductionEnv(source: Record<string, string | undefined> = process.env) {
  return ProductionRequiredAuthEnvSchema.parse(source);
}
