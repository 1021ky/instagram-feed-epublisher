/**
 * @file 全 BFF API 共通の例外→HTTP エラーレスポンス変換ヘルパー。
 */
import { NextResponse } from "next/server";
import { ApiUnauthorizedError, ApiValidationError } from "@/lib/http/errors";
import { InstagramGraphApiError } from "@/lib/instagram/meta-api-client";

/**
 * エラーログ出力に必要な最小ロガーインターフェース。
 */
export type ApiErrorLogger = {
  error: (message: string, meta?: Record<string, unknown>) => void;
};

/**
 * 例外種別に応じた適切な HTTP ステータスコードを解決する。
 *
 * - 入力検証エラー / JSON 構文エラー -> 400
 * - 未ログイン・認証トークン欠落 -> 401
 * - Meta Graph API 例外 -> `recommendedHttpStatus` (400 / 401 / 429 / 502 / 504)
 * - その他予期せぬエラー -> 500
 */
export function resolveApiErrorStatus(error: unknown): number {
  if (error instanceof ApiValidationError || error instanceof SyntaxError) {
    return 400;
  }
  if (error instanceof ApiUnauthorizedError) {
    return 401;
  }
  if (error instanceof InstagramGraphApiError) {
    return error.recommendedHttpStatus;
  }
  if (error instanceof Error && error.message === "未ログインです") {
    return 401;
  }
  return 500;
}

/**
 * 例外を構造化ログへ記録しつつ、統一フォーマットの JSON エラーレスポンスへ変換する。
 */
export function toApiErrorResponse(
  error: unknown,
  logger: ApiErrorLogger,
  logLabel: string,
): NextResponse {
  const message = error instanceof Error ? error.message : "不明なエラー";
  const status = resolveApiErrorStatus(error);
  const stack = status >= 500 && error instanceof Error ? error.stack : undefined;

  logger.error(logLabel, {
    error: message,
    status,
    ...(stack ? { stack } : {}),
  });

  return NextResponse.json({ error: message }, { status });
}
