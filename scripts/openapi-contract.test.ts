/**
 * @file 外部 Meta Graph API の OpenAPI 3.1 契約仕様およびローカルモックサーバーの単体・契約テスト。
 */
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import {
  assertValidOpenApiSchema,
  loadInstagramOpenApiSpec,
  validateOpenApiSchema,
} from "./openapi-contract.mjs";
import { createMockInstagramHandler } from "./mock-instagram-server.mjs";

describe("外部 Meta Graph API OpenAPI 3.1 契約仕様およびスキーマ検証器", () => {
  const spec = loadInstagramOpenApiSpec();

  it("docs/openapi/instagram-graph-api.openapi.yaml は外部 Meta OAuth / Graph API 専用であり内部 BFF パスを含まないこと", () => {
    expect(spec.openapi).toBe("3.1.0");
    const paths = spec.paths as Record<string, unknown>;
    expect(paths["/oauth/authorize"]).toBeDefined();
    expect(paths["/oauth/access_token"]).toBeDefined();
    expect(paths["/access_token"]).toBeDefined();
    expect(paths["/me"]).toBeDefined();
    expect(paths["/me/media"]).toBeDefined();
    expect(paths["/api/instagram/hashtags"]).toBeUndefined();
  });

  it("必須フィールド欠落や未定義プロパティを含む不正な GraphErrorResponse ペイロードを拒否すること", () => {
    const missingField = validateOpenApiSchema(spec, "GraphUserProfile", {
      id: "",
      unexpectedKey: true,
    });
    expect(missingField.valid).toBe(false);
    expect(missingField.errors.length).toBeGreaterThanOrEqual(3);

    expect(() =>
      assertValidOpenApiSchema(spec, "GraphErrorResponse", {
        error: { message: "bad", unexpectedKey: true },
      }),
    ).toThrow(/OpenAPI contract violation/);
  });

  it("createMockInstagramHandler が OAuth・/me・/me/media の OpenAPI 準拠レスポンスを返すこと", async () => {
    const handler = createMockInstagramHandler({
      baseDate: new Date("2026-10-20T09:00:00.000Z"),
    });
    const baseUrl = "http://127.0.0.1:4010";

    const healthRes = await handler(new Request(`${baseUrl}/health`));
    expect(healthRes.status).toBe(200);

    const codeVerifier = "mock_pkce_verifier_e2e";
    const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
    const authRes = await handler(
      new Request(
        `${baseUrl}/oauth/authorize?client_id=test&redirect_uri=${encodeURIComponent("http://localhost:3100/callback")}&response_type=code&state=xyz&code_challenge=${codeChallenge}&code_challenge_method=S256`,
      ),
    );
    expect(authRes.status).toBe(302);
    const callbackUrl = new URL(authRes.headers.get("location") ?? "");
    expect(callbackUrl.origin + callbackUrl.pathname).toBe("http://localhost:3100/callback");
    expect(callbackUrl.searchParams.get("state")).toBe("xyz");
    const authorizationCode = callbackUrl.searchParams.get("code");
    expect(authorizationCode).toBeTruthy();

    const shortRes = await handler(
      new Request(`${baseUrl}/oauth/access_token`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: `code=${authorizationCode}&grant_type=authorization_code&code_verifier=${codeVerifier}`,
      }),
    );
    expect(shortRes.status).toBe(200);
    const shortJson = (await shortRes.json()) as { access_token: string };
    assertValidOpenApiSchema(spec, "OAuthShortTokenResponse", shortJson);

    const longRes = await handler(
      new Request(
        `${baseUrl}/access_token?grant_type=ig_exchange_token&client_secret=sec&access_token=${shortJson.access_token}`,
      ),
    );
    expect(longRes.status).toBe(200);
    const longJson = (await longRes.json()) as { access_token: string };
    assertValidOpenApiSchema(spec, "OAuthLongTokenResponse", longJson);

    const meRes = await handler(
      new Request(`${baseUrl}/me?fields=id,username&access_token=${longJson.access_token}`),
    );
    expect(meRes.status).toBe(200);
    assertValidOpenApiSchema(spec, "GraphUserProfile", await meRes.json());

    const mediaPage1 = await handler(
      new Request(
        `${baseUrl}/me/media?fields=id,caption,media_url,permalink,timestamp&limit=3&access_token=${longJson.access_token}`,
      ),
    );
    expect(mediaPage1.status).toBe(200);
    const mediaJson1 = (await mediaPage1.json()) as {
      data: unknown[];
      paging?: { cursors?: { after?: string } };
    };
    assertValidOpenApiSchema(spec, "GraphMediaListResponse", mediaJson1);
    expect(mediaJson1.data).toHaveLength(3);
    expect(mediaJson1.paging?.cursors?.after).toBe("3");

    const errRes = await handler(
      new Request(`${baseUrl}/me/media?fields=id&access_token=invalid_token`),
    );
    expect(errRes.status).toBe(400);
    assertValidOpenApiSchema(spec, "GraphErrorResponse", await errRes.json());
  });

  it("CAROUSEL_ALBUM（children付き）や VIDEO（thumbnail_url付き）を含む GraphMediaListResponse を検証・許容すること", () => {
    const result = validateOpenApiSchema(spec, "GraphMediaListResponse", {
      data: [
        {
          id: "carousel-1",
          caption: "カルーセルテスト",
          media_type: "CAROUSEL_ALBUM",
          media_url: "https://example.com/c1.jpg",
          permalink: "https://www.instagram.com/p/carousel-1/",
          timestamp: "2026-10-20T09:00:00.000Z",
          children: {
            data: [
              {
                id: "child-1",
                media_type: "IMAGE",
                media_url: "https://example.com/c1.jpg",
              },
              {
                id: "child-2",
                media_type: "VIDEO",
                media_url: "https://example.com/c2.mp4",
                thumbnail_url: "https://example.com/c2-thumb.jpg",
              },
            ],
          },
        },
      ],
    });
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });
});
