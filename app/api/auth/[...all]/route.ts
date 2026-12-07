/**
 * @file Better Auth の Next.js Route Handler (`/api/auth/[...all]`)。
 */
import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth/index.server";
import { getLogger } from "@/lib/logger";

const logger = getLogger("api.auth");

/** Better Auth が生成する GET / POST ハンドラ群 */
const handlers = toNextJsHandler(auth);

/** ログ出力時に長さを残してマスクすべき認証関連クエリパラメータ名 */
const sensitiveParams = new Set([
  "code",
  "state",
  "access_token",
  "refresh_token",
  "id_token",
  "client_secret",
]);

/**
 * URL のクエリパラメータから認証用の機密値を長さのみ残したマスク形式へ変換する。
 */
const sanitizeParams = (url: URL) => {
  const result: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    if (sensitiveParams.has(key.toLowerCase())) {
      result[key] = `***(${value.length})`;
    } else {
      result[key] = value;
    }
  });
  return result;
};

/**
 * サインインおよび OAuth コールバックリクエストの診断情報を構造化ログへ記録する。
 */
const logAuthRequest = (request: Request) => {
  const url = new URL(request.url);
  const pathname = url.pathname;
  if (!pathname.startsWith("/api/auth/")) {
    return;
  }
  if (!pathname.includes("sign-in") && !pathname.includes("callback")) {
    return;
  }
  logger.info("Auth request", {
    method: request.method,
    pathname,
    params: sanitizeParams(url),
    host: request.headers.get("host"),
    proto: request.headers.get("x-forwarded-proto") ?? url.protocol,
  });
};

/**
 * Better Auth の GET リクエストを処理する。
 */
export const GET = async (request: Request) => {
  logAuthRequest(request);
  return handlers.GET(request);
};

/**
 * Better Auth の POST リクエストを処理する。
 */
export const POST = async (request: Request) => {
  logAuthRequest(request);
  return handlers.POST(request);
};
