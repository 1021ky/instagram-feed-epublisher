/**
 * @file Session service for resolving Instagram access tokens from Better Auth sessions.
 */
import { auth } from "./better-auth";
import { ApiUnauthorizedError } from "@/lib/http";
import { getLogger } from "@/lib/logger";

const logger = getLogger("auth.session");

/**
 * Resolves the Instagram access token from the current session.
 *
 * @param request - The incoming request object
 * @returns The Instagram access token
 * @throws ApiUnauthorizedError if the user is not authenticated or access token is missing
 */
export async function resolveInstagramAccessToken(request: Request): Promise<string> {
  const session = await auth.api.getSession({
    headers: request.headers,
  });

  if (!session?.user) {
    throw new ApiUnauthorizedError("未ログインです");
  }

  // getAccessToken API が利用可能な場合はアクセストークンを直接取得（ステートレス Cookie 対応）
  if (typeof (auth.api as Record<string, unknown>).getAccessToken === "function") {
    try {
      const tokenResult = await (
        auth.api as unknown as {
          getAccessToken: (options: {
            headers: Headers;
            body: {
              useAccountCookie?: boolean;
            };
          }) => Promise<{ accessToken?: string } | null>;
        }
      ).getAccessToken({
        headers: request.headers,
        body: { useAccountCookie: true },
      });
      if (tokenResult?.accessToken) {
        return tokenResult.accessToken;
      }
    } catch (error) {
      logger.warn("Access token lookup from account cookie failed", { error });
    }
  }

  // Get user accounts linked to the user
  if (typeof (auth.api as Record<string, unknown>).listUserAccounts === "function") {
    const accounts = await (
      auth.api as unknown as {
        listUserAccounts: (options: {
          headers: Headers;
        }) => Promise<Array<{ providerId: string; accessToken?: string }>>;
      }
    ).listUserAccounts({
      headers: request.headers,
    });

    const instagramAccount = accounts.find((account) => account.providerId === "instagram");
    if (instagramAccount?.accessToken) {
      return instagramAccount.accessToken;
    }
  }

  throw new ApiUnauthorizedError("Instagram access token not found in session");
}
