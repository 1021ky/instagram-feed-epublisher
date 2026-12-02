/**
 * @file ユーザー退会（セッション破棄）向けクライアント API ラッパー。
 */
import { type UserDeleteResponse, UserDeleteResponseSchema } from "@/lib/auth/user-delete.schema";
import { extractApiErrorDetail, parseValidatedJsonResponse } from "@/lib/client/api-client";

export type { UserDeleteResponse };

/**
 * サーバー側の Better Auth セッション・認証 Cookie を破棄する退会 API を呼び出す。
 */
export async function requestAccountDeletion(): Promise<UserDeleteResponse> {
  const response = await fetch("/api/user/delete", {
    method: "POST",
    credentials: "include",
  });

  if (!response.ok) {
    const detail = await extractApiErrorDetail(response);
    throw new Error(detail || "退会処理に失敗しました");
  }

  return parseValidatedJsonResponse(response, UserDeleteResponseSchema, "退会処理に失敗しました");
}
