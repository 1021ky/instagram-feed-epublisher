import { NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import {
  BETTER_AUTH_COOKIE_NAMES,
  clearBetterAuthCookies,
  getClearedBetterAuthCookieCount,
  isSecureRequest,
} from "@/lib/auth/account-deletion-service";

describe("退会時 Cookie 破棄サービス (account-deletion-service)", () => {
  it.each([
    {
      label: "x-forwarded-proto が https",
      url: "http://localhost/api/user/delete",
      headers: { "x-forwarded-proto": "https" } as Record<string, string>,
      expected: true,
    },
    {
      label: "x-forwarded-proto が http",
      url: "https://feedstobook.ksanchu.page/api/user/delete",
      headers: { "x-forwarded-proto": "http" } as Record<string, string>,
      expected: false,
    },
    {
      label: "ヘッダーなし・URL が https",
      url: "https://localhost/api/user/delete",
      headers: {} as Record<string, string>,
      expected: true,
    },
    {
      label: "ヘッダーなし・URL が http",
      url: "http://localhost/api/user/delete",
      headers: {} as Record<string, string>,
      expected: false,
    },
  ])("セキュアコンテキスト判定 (isSecureRequest): $label", ({ url, headers, expected }) => {
    const request = new Request(url, { method: "POST", headers });
    expect(isSecureRequest(request)).toBe(expected);
  });

  it("全 Better Auth Cookie および __Secure- / __Host- 接頭辞付き候補を失効させ件数を返すこと", () => {
    const response = NextResponse.json({ ok: true });
    const request = new Request("https://feedstobook.ksanchu.page/api/user/delete", {
      method: "POST",
      headers: { "x-forwarded-proto": "https" },
    });

    const clearedCount = clearBetterAuthCookies(response, request);

    expect(clearedCount).toBe(getClearedBetterAuthCookieCount());
    expect(clearedCount).toBe(BETTER_AUTH_COOKIE_NAMES.length * 3);
    expect(response.cookies.get("better-auth.session_token")?.maxAge).toBe(0);
    expect(response.cookies.get("better-auth.session_token")?.secure).toBe(true);
    expect(response.cookies.get("__Secure-better-auth.session_data")?.maxAge).toBe(0);
    expect(response.cookies.get("__Host-better-auth.account_data")?.maxAge).toBe(0);
  });
});
