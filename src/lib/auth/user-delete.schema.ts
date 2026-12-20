/**
 * @file 退会（セッション破棄）API 向け Zod v4 レスポンススキーマ定義。
 */
import { z } from "zod";

/**
 * `POST /api/user/delete` の成功レスポンス Zod スキーマ。
 */
export const UserDeleteResponseSchema = z
  .object({
    ok: z.literal(true).meta({
      description: "セッションおよび認証 Cookie の破棄完了フラグ",
      examples: [true],
    }),
  })
  .meta({
    id: "UserDeleteResponse",
    description: "退会（セッション・Cookie 破棄）API の成功レスポンス",
  });

/**
 * `POST /api/user/delete` の成功レスポンス型。
 */
export type UserDeleteResponse = z.output<typeof UserDeleteResponseSchema>;
