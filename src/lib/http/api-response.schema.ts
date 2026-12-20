/**
 * @file 全 BFF API で共通利用する JSON エラーレスポンスの Zod v4 スキーマ定義。
 */
import { z } from "zod";

/**
 * 全 BFF API 共通のエラーレスポンス Zod スキーマ。
 */
export const ApiErrorResponseSchema = z
  .object({
    error: z
      .string()
      .min(1)
      .meta({
        description: "利用者向けエラーメッセージ",
        examples: ["未ログインです"],
      }),
  })
  .meta({
    id: "BffErrorResponse",
    description: "BFF API 共通のエラーレスポンス",
  });

/**
 * BFF API 共通エラーレスポンスの型。
 */
export type ApiErrorResponse = z.output<typeof ApiErrorResponseSchema>;
