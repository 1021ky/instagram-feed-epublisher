/**
 * @file BFF HTTP 境界のサーバー専用公開 API（NextResponse エラー変換ヘルパー）。
 */
import "server-only";

export { type ApiErrorLogger, resolveApiErrorStatus, toApiErrorResponse } from "./error-response";
