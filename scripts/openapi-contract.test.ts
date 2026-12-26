/**
 * @file 外部 Meta Graph API の OpenAPI 3.1 契約仕様およびローカルモックサーバー（`yaml` + `ajv` + `openapi-backend`）の単体・契約テスト。
 */
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import {
  assertValidOpenApiSchema,
  loadInstagramOpenApiSpec,
  validateOpenApiSchema,
} from "./openapi-contract.mjs";
import { createMockInstagramHandler } from "./mock-instagram-server.mjs";

/** テスト間で共有するベース URL */
const MOCK_BASE_URL = "http://127.0.0.1:4010";

/** 契約テストで共通利用する基準日時 */
const MOCK_BASE_DATE = new Date("2026-10-20T09:00:00.000Z");

describe("外部 Meta Graph API OpenAPI 3.1 契約仕様およびスキーマ検証器", () => {
  const spec = loadInstagramOpenApiSpec();

  it("docs/openapi/instagram-graph-api.openapi.yaml は外部 Meta OAuth / Graph API 専用であり内部 BFF パスやモック固有ルートを含まないこと", () => {
    expect(spec.openapi).toBe("3.1.0");
    const paths = spec.paths as Record<string, unknown>;
    expect(paths["/oauth/authorize"]).toBeDefined();
    expect(paths["/oauth/access_token"]).toBeDefined();
    expect(paths["/access_token"]).toBeDefined();
    expect(paths["/me"]).toBeDefined();
    expect(paths["/me/media"]).toBeDefined();
    expect(paths["/api/instagram/hashtags"]).toBeUndefined();
    expect(paths["/health"]).toBeUndefined();
    expect(paths["/mock-avatar.svg"]).toBeUndefined();
  });

  it("必須フィールド欠落や未定義プロパティを含む不正な GraphUserProfile / GraphErrorResponse ペイロードを拒否すること", () => {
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

  it("未定義スキーマ名を指定した場合に valid: false とエラーメッセージを返すこと", () => {
    const result = validateOpenApiSchema(spec, "NonExistentSchema", {});
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual(["Unknown OpenAPI schema: NonExistentSchema"]);
  });

  it.each([
    {
      label: "https URL と ISO 8601 日時（有効）",
      item: {
        id: "ok-1",
        media_url: "https://example.com/a.jpg",
        permalink: "https://www.instagram.com/p/ok-1/",
        timestamp: "2026-10-20T09:00:00.000Z",
      },
      expectedValid: true,
    },
    {
      label: "data:image/svg+xml URI（有効）",
      item: {
        id: "ok-2",
        media_url: "data:image/svg+xml;charset=UTF-8,%3Csvg%3E%3C%2Fsvg%3E",
        permalink: "https://www.instagram.com/p/ok-2/",
        timestamp: "2026-10-20T09:00:00Z",
      },
      expectedValid: true,
    },
    {
      label: "不正な URI 形式（無効）",
      item: {
        id: "ng-1",
        media_url: "not-a-valid-uri",
        permalink: "https://www.instagram.com/p/ng-1/",
        timestamp: "2026-10-20T09:00:00.000Z",
      },
      expectedValid: false,
    },
    {
      label: "不正な date-time 形式（無効）",
      item: {
        id: "ng-2",
        media_url: "https://example.com/a.jpg",
        permalink: "https://www.instagram.com/p/ng-2/",
        timestamp: "2026-10-20 09:00:00",
      },
      expectedValid: false,
    },
  ])("ajv-formats によるフォーマット検証: $label", ({ item, expectedValid }) => {
    const result = validateOpenApiSchema(spec, "GraphMediaListResponse", {
      data: [item],
    });
    expect(result.valid).toBe(expectedValid);
  });

  it("createMockInstagramHandler が OAuth・/me・/me/media・ユーティリティルートの OpenAPI 準拠レスポンスを返すこと", async () => {
    const handler = createMockInstagramHandler({ baseDate: MOCK_BASE_DATE });

    const healthRes = await handler(new Request(`${MOCK_BASE_URL}/health`));
    expect(healthRes.status).toBe(200);

    const avatarRes = await handler(new Request(`${MOCK_BASE_URL}/mock-avatar.svg`));
    expect(avatarRes.status).toBe(200);
    expect(avatarRes.headers.get("content-type")).toContain("image/svg+xml");

    const codeVerifier = "mock_pkce_verifier_e2e";
    const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
    const authRes = await handler(
      new Request(
        `${MOCK_BASE_URL}/oauth/authorize?client_id=test&redirect_uri=${encodeURIComponent("http://localhost:3100/callback")}&response_type=code&state=xyz&enable_fb_login=0&code_challenge=${codeChallenge}&code_challenge_method=S256`,
      ),
    );
    expect(authRes.status).toBe(302);
    const callbackUrl = new URL(authRes.headers.get("location") ?? "");
    expect(callbackUrl.origin + callbackUrl.pathname).toBe("http://localhost:3100/callback");
    expect(callbackUrl.searchParams.get("state")).toBe("xyz");
    const authorizationCode = callbackUrl.searchParams.get("code");
    expect(authorizationCode).toBeTruthy();

    const shortRes = await handler(
      new Request(`${MOCK_BASE_URL}/oauth/access_token`, {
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
        `${MOCK_BASE_URL}/access_token?grant_type=ig_exchange_token&client_secret=sec&access_token=${shortJson.access_token}`,
      ),
    );
    expect(longRes.status).toBe(200);
    const longJson = (await longRes.json()) as { access_token: string };
    assertValidOpenApiSchema(spec, "OAuthLongTokenResponse", longJson);

    const meRes = await handler(
      new Request(
        `${MOCK_BASE_URL}/me?fields=id,username,profile_picture_url&access_token=${longJson.access_token}`,
      ),
    );
    expect(meRes.status).toBe(200);
    const meJson = (await meRes.json()) as { profile_picture_url?: string };
    assertValidOpenApiSchema(spec, "GraphUserProfile", meJson);
    expect(meJson.profile_picture_url).toBe(`${MOCK_BASE_URL}/mock-avatar.svg`);

    const mediaPage1 = await handler(
      new Request(
        `${MOCK_BASE_URL}/me/media?fields=id,caption,media_url,permalink,timestamp&limit=3&access_token=${longJson.access_token}`,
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
  });

  it.each([
    {
      label: "/oauth/authorize の PKCE パラメータ欠落（openapi-backend 検証）",
      requestUrl: `${MOCK_BASE_URL}/oauth/authorize?client_id=test&redirect_uri=${encodeURIComponent("http://localhost:3100/callback")}&response_type=code`,
      expectedStatus: 400,
      expectedCode: 100,
    },
    {
      label: "/me/media の無効な access_token",
      requestUrl: `${MOCK_BASE_URL}/me/media?fields=id&access_token=invalid_token`,
      expectedStatus: 400,
      expectedCode: 190,
    },
    {
      label: "/me/media の access_token 欠落（openapi-backend 検証）",
      requestUrl: `${MOCK_BASE_URL}/me/media?fields=id`,
      expectedStatus: 400,
      expectedCode: 190,
    },
    {
      label: "/me の fields 欠落（openapi-backend 検証）",
      requestUrl: `${MOCK_BASE_URL}/me?access_token=valid_token`,
      expectedStatus: 400,
      expectedCode: 100,
    },
    {
      label: "/access_token の grant_type 不正（openapi-backend 検証）",
      requestUrl: `${MOCK_BASE_URL}/access_token?grant_type=invalid&client_secret=sec&access_token=tok`,
      expectedStatus: 400,
      expectedCode: 100,
    },
    {
      label: "未定義パス（404）",
      requestUrl: `${MOCK_BASE_URL}/unknown/endpoint`,
      expectedStatus: 404,
      expectedCode: 100,
    },
  ])(
    "異常系リクエスト（$label）で GraphErrorResponse 準拠のエラー応答を返すこと",
    async ({ requestUrl, expectedStatus, expectedCode }) => {
      const handler = createMockInstagramHandler({ baseDate: MOCK_BASE_DATE });
      const res = await handler(new Request(requestUrl));
      expect(res.status).toBe(expectedStatus);

      const body = (await res.json()) as { error: { code?: number } };
      assertValidOpenApiSchema(spec, "GraphErrorResponse", body);
      expect(body.error.code).toBe(expectedCode);
    },
  );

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
