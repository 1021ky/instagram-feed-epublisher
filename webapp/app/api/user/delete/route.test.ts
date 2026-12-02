import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/session-service", () => ({
  resolveInstagramAccessToken: vi.fn(),
}));

import { POST } from "./route";
import { assertValidOpenApiSchema } from "../../../../scripts/openapi-contract.mjs";
import { buildBffOpenApiDocument } from "../../../../scripts/openapi/bff-document";
import { resolveInstagramAccessToken } from "@/lib/auth/session-service";
import { UserDeleteResponseSchema } from "@/lib/auth/user-delete.schema";
import { ApiUnauthorizedError } from "@/lib/http/errors";

/** BFF OpenAPI 3.1 契約検証に用いるドキュメント */
const bffSpec = buildBffOpenApiDocument();

const mockedResolveInstagramAccessToken = resolveInstagramAccessToken as unknown as ReturnType<
  typeof vi.fn
>;

describe("退会・セッション破棄 API (POST /api/user/delete)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("退会成功時は Better Auth Cookie を破棄し 200 OK を返すこと", async () => {
    mockedResolveInstagramAccessToken.mockResolvedValue("token");

    const response = await POST(
      new Request("https://localhost/api/user/delete", { method: "POST" }),
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(UserDeleteResponseSchema.safeParse(body).success).toBe(true);
    assertValidOpenApiSchema(bffSpec, "UserDeleteResponse", body);
    expect(body).toEqual({ ok: true });

    expect(response.cookies.get("better-auth.session_token")?.maxAge).toBe(0);
    expect(response.cookies.get("better-auth.account_data")?.maxAge).toBe(0);
    expect(response.cookies.get("__Secure-better-auth.session_data")?.maxAge).toBe(0);
  });

  it("HTTPS リクエストでは Cookie に secure 属性が付与されること", async () => {
    mockedResolveInstagramAccessToken.mockResolvedValue("token");

    const response = await POST(
      new Request("https://feedstobook.ksanchu.page/api/user/delete", {
        method: "POST",
        headers: { "x-forwarded-proto": "https" },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.cookies.get("better-auth.session_token")?.secure).toBe(true);
  });

  it.each([
    {
      label: "未ログイン",
      error: new ApiUnauthorizedError("未ログインです"),
      expectedError: "未ログインです",
    },
    {
      label: "トークン欠落",
      error: new ApiUnauthorizedError("Instagram access token not found in session"),
      expectedError: "Instagram access token not found in session",
    },
  ])("認証エラー ($label) 時は 401 を返すこと", async ({ error, expectedError }) => {
    mockedResolveInstagramAccessToken.mockRejectedValue(error);

    const response = await POST(
      new Request("https://localhost/api/user/delete", { method: "POST" }),
    );

    expect(response.status).toBe(401);
    const body = await response.json();
    assertValidOpenApiSchema(bffSpec, "BffErrorResponse", body);
    expect(body).toEqual({ error: expectedError });
  });

  it("予期せぬエラー発生時は 500 を返すこと", async () => {
    mockedResolveInstagramAccessToken.mockRejectedValue(new Error("Database failure"));

    const response = await POST(
      new Request("https://localhost/api/user/delete", { method: "POST" }),
    );

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: "Database failure",
    });
  });
});
