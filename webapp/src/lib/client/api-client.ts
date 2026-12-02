/**
 * @file BFF API クライアント共通のエラーレスポンス解析および Zod ランタイムレスポンス検証ヘルパー。
 */
import type { z } from "zod";
import { ApiErrorResponseSchema } from "@/lib/http/api-response.schema";

/**
 * エラー応答から利用者向けエラー詳細を抽出する。
 * `BffErrorResponse` 形式 JSON の場合は `error` フィールドを、それ以外は生テキストを返す。
 */
export async function extractApiErrorDetail(response: Response): Promise<string> {
  const errorText = await response.text();
  try {
    const parsedJson: unknown = JSON.parse(errorText);
    const validated = ApiErrorResponseSchema.safeParse(parsedJson);
    if (validated.success) {
      return validated.data.error;
    }
  } catch {
    // JSON でない場合はレスポンステキストをそのまま使う
  }
  return errorText;
}

/**
 * ステータスコードとエラー詳細を含む共通フォーマットのエラーメッセージを生成する。
 */
export function formatApiErrorMessage(prefix: string, status: number, detail: string): string {
  return `${prefix}: ${status} - ${detail}`;
}

/**
 * 正常応答の JSON ボディを Zod スキーマでランタイム検証し、型安全な結果を返す。
 */
export async function parseValidatedJsonResponse<TSchema extends z.ZodType>(
  response: Response,
  schema: TSchema,
  errorPrefix: string,
): Promise<z.output<TSchema>> {
  const raw: unknown = await response.json();
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`${errorPrefix}: レスポンス形式が不正です`);
  }
  return parsed.data;
}
