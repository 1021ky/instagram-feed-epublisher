/**
 * @file 退会時の Better Auth 認証 Cookie 破棄およびセキュアコンテキスト判定サービス。
 */
import type { NextResponse } from "next/server";

/**
 * 退会時に破棄対象となる Better Auth の主要 Cookie 名一覧。
 */
export const BETTER_AUTH_COOKIE_NAMES = [
  "better-auth.session_token",
  "better-auth.session_data",
  "better-auth.account_data",
  "better-auth.dont_remember",
  "better-auth.two_factor",
] as const;

const COOKIE_PREFIX_CANDIDATES = ["", "__Secure-", "__Host-"] as const;

/**
 * 破棄対象となる全 Cookie 候補数を返す。
 */
export function getClearedBetterAuthCookieCount(): number {
  return BETTER_AUTH_COOKIE_NAMES.length * COOKIE_PREFIX_CANDIDATES.length;
}

/**
 * リクエストがセキュアコンテキスト（HTTPS）上で処理されているかを判定する。
 */
export function isSecureRequest(request: Request): boolean {
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedProto) {
    return forwardedProto === "https";
  }

  return new URL(request.url).protocol === "https:";
}

/**
 * Better Auth が利用する主要 Cookie および接頭辞付き候補をすべて期限切れにして破棄する。
 */
export function clearBetterAuthCookies(response: NextResponse, request: Request): number {
  const secure = isSecureRequest(request);

  for (const name of BETTER_AUTH_COOKIE_NAMES) {
    for (const prefix of COOKIE_PREFIX_CANDIDATES) {
      response.cookies.set({
        name: `${prefix}${name}`,
        value: "",
        expires: new Date(0),
        maxAge: 0,
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        secure,
      });
    }
  }

  return getClearedBetterAuthCookieCount();
}
