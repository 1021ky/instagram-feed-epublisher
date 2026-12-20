/**
 * @file BFF HTTP 境界のクライアント・サーバー共用公開 API（共通エラークラス・レスポンススキーマ）。
 */
export { type ApiErrorResponse, ApiErrorResponseSchema } from "./api-response.schema";
export { ApiUnauthorizedError, ApiValidationError } from "./errors";
