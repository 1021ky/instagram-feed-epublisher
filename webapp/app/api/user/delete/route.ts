/**
 * @file 退会 API ルート (`POST /api/user/delete`)。
 * Better Auth の認証 Cookie を破棄し、サーバー側のステートレスセッションを完全クリアする。
 *
 * 【Instagram 側の認可失効に関する仕様上の注意】
 * Meta / Instagram Graph API では、サードパーティアプリからユーザーの認可（許可済みアプリ）を
 * リモートで抹消・アンインストールする API エンドポイント（DELETE /me/permissions）は提供されていません。
 * そのため、本アプリ側の退会責務は保持しているセッション・暗号化 Cookie を破棄して
 * トークン利用を終了することであり、Instagram アカウント側の連携登録を完全に解除するには
 * ユーザー本人が Instagram の「設定 > アプリとウェブサイト」から削除する必要があります。
 */
import { NextResponse } from "next/server";
import { clearBetterAuthCookies } from "@/lib/auth/account-deletion-service";
import { resolveInstagramAccessToken } from "@/lib/auth/session-service";
import { toApiErrorResponse } from "@/lib/http/error-response";
import { getLogger } from "@/lib/logger";

const logger = getLogger("api.user.delete");

/**
 * 現在のセッション（ログイン状態）を確認し、Better Auth Cookie を削除して未ログイン状態へ戻す。
 */
export async function POST(request: Request) {
  try {
    await resolveInstagramAccessToken(request);

    const response = NextResponse.json({ ok: true });
    const cookieCount = clearBetterAuthCookies(response, request);

    logger.info("User session and cookies cleared for account deletion", {
      cookieCount,
    });

    return response;
  } catch (error) {
    return toApiErrorResponse(error, logger, "User deletion failed");
  }
}
