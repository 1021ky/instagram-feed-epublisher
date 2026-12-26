/**
 * @file OpenAPI 3.1 駆動のローカル Mock Instagram OAuth & Graph API サーバー（`openapi-backend` + `ajv`）。
 *
 * Playwright E2E テストおよび Vitest 結合テストで Next.js 全体（Better Auth → Route Handler →
 * `graph-client.ts` / `profile-client.ts` → `meta-api-client.ts`）を本番 Meta サーバーへ触れずに検証する。
 * 外部 API のルーティング・必須パラメータ検証は `docs/openapi/instagram-graph-api.openapi.yaml` と
 * `openapi-backend` が担い、レスポンス JSON は `openapi-contract.mjs`（`ajv`）で仕様準拠チェックを行う。
 * `/health`・`/mock-avatar.svg` 等のモック固有ルートは OpenAPI YAML に含めず前段ハンドラで分離する。
 */
import http from "node:http";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import addFormats from "ajv-formats";
import { OpenAPIBackend } from "openapi-backend";
import { assertValidOpenApiSchema, loadInstagramOpenApiSpec } from "./openapi-contract.mjs";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 決定論的なオフライン描画用のインライン SVG データ URL を生成する。
 *
 * @param {number} index - 色相計算に用いる連番インデックス
 * @param {string} label - SVG 中央に描画するテキストラベル
 * @returns {string} UTF-8 エンコード済みの `data:image/svg+xml` URL
 */
function buildMockSvgDataUrl(index, label) {
  const hue = (index * 47) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><rect width="600" height="600" fill="hsl(${hue} 75% 55%)"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="36" fill="#fff">${label}</text></svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

/**
 * `baseDate` を基準とした決定論的なモック Instagram 投稿一覧を生成する。
 *
 * 8 投稿全体の期待ハッシュタグ件数:
 * - `100日チャレンジ`: 4 投稿
 * - `京都カフェ`: 3 投稿
 * - `朝活`: 2 投稿
 * - `読書記録`: 2 投稿
 * - `写真好きな人と繋がりたい`: 1 投稿
 * - `travel`: 1 投稿
 * （`https://example.com#ignore` はハッシュタグではないため `hashtag-service.ts` で除外される。）
 *
 * @param {Date} [baseDate] - 投稿タイムスタンプ算出の基準日時
 */
export function buildDeterministicMockMedia(baseDate = new Date()) {
  const anchorMs = Date.UTC(
    baseDate.getUTCFullYear(),
    baseDate.getUTCMonth(),
    baseDate.getUTCDate(),
    9,
    0,
    0,
  );

  const rawItems = [
    {
      id: "18000000000000001",
      daysAgo: 1,
      caption: "朝のランニングと読書記録 #100日チャレンジ #朝活 #読書記録",
    },
    {
      id: "18000000000000002",
      daysAgo: 2,
      caption: "お気に入りの抹茶ラテ #京都カフェ #100日チャレンジ",
    },
    {
      id: "18000000000000003",
      daysAgo: 3,
      caption: "鴨川沿いを散歩しました #京都カフェ #写真好きな人と繋がりたい",
    },
    {
      id: "18000000000000004",
      daysAgo: 4,
      caption: "週末のカフェ巡り ＃京都カフェ #100日チャレンジ",
    },
    {
      id: "18000000000000005",
      daysAgo: 5,
      caption: "新しい本を読み始めました #読書記録 #100日チャレンジ #100日チャレンジ",
    },
    {
      id: "18000000000000006",
      daysAgo: 6,
      caption: "早起き成功！ #朝活",
    },
    {
      id: "18000000000000007",
      daysAgo: 7,
      caption: "ハッシュタグなしの日常投稿です。",
    },
    {
      id: "18000000000000008",
      daysAgo: 8,
      caption: "参考リンク https://example.com#ignore と旅メモ #Travel",
    },
  ];

  return rawItems.map((entry, idx) => {
    const baseItem = {
      id: entry.id,
      caption: entry.caption,
      media_type: idx === 2 ? "CAROUSEL_ALBUM" : "IMAGE",
      media_url: buildMockSvgDataUrl(idx + 1, `Post ${idx + 1}`),
      permalink: `https://www.instagram.com/p/mockpost${idx + 1}/`,
      timestamp: new Date(anchorMs - entry.daysAgo * DAY_MS).toISOString(),
    };

    if (idx === 2) {
      return {
        ...baseItem,
        children: {
          data: [1, 2, 3].map((slide) => ({
            id: `${entry.id}_child_${slide}`,
            media_type: "IMAGE",
            media_url: buildMockSvgDataUrl(idx + slide + 10, `Post ${idx + 1} (${slide}/3)`),
          })),
        },
      };
    }

    return baseItem;
  });
}

/**
 * JSON ペイロードを OpenAPI スキーマで検証した上で Web `Response` を組み立てる。
 *
 * @param {number} status - HTTP ステータスコード
 * @param {Record<string, any>} spec - パース済み OpenAPI 仕様オブジェクト
 * @param {string | null} schemaName - 検証対象の `components.schemas` キー（不要時は `null`）
 * @param {unknown} payload - 返却する JSON ペイロード
 * @returns {Response} 検証済み JSON を含む Web `Response` オブジェクト
 */
function buildValidatedJsonResponse(status, spec, schemaName, payload) {
  if (schemaName) {
    assertValidOpenApiSchema(spec, schemaName, payload);
  }
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

/**
 * OpenAPI 仕様外であるモックサーバー固有ユーティリティルート（`/health`, `/mock-avatar.svg`）を処理する。
 *
 * @param {Request} request - 受信した Web 標準リクエスト
 * @param {URL} url - パース済みリクエスト URL
 * @param {Record<string, any>} spec - パース済み OpenAPI 仕様オブジェクト
 * @returns {Response | null} 該当ルートであれば `Response`、それ以外は `null`
 */
function handleUtilityRequest(request, url, spec) {
  if (request.method === "GET" && url.pathname === "/health") {
    return buildValidatedJsonResponse(200, spec, null, { status: "ok" });
  }

  if (request.method === "GET" && url.pathname === "/mock-avatar.svg") {
    const avatarSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="60" fill="#0f172a"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="36" font-weight="700" fill="#fff">E2E</text></svg>`;
    return new Response(avatarSvg, {
      status: 200,
      headers: {
        "content-type": "image/svg+xml; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  }

  return null;
}

/**
 * OAuth 2.0 認可エンドポイント（`GET /oauth/authorize`）。
 * PKCE（`S256`）チャレンジをメモリへ記録し、認可コード・`state` を付与して `redirect_uri` へ 302 リダイレクトする。
 *
 * @param {import("openapi-backend").Context} _context - `openapi-backend` のリクエストコンテキスト
 * @param {URL} url - パース済みリクエスト URL
 * @param {{ spec: Record<string, any>; pkceChallenges: Map<string, string> }} state - モックサーバー共有状態
 * @returns {Response} 302 リダイレクトまたは 400 `GraphErrorResponse`
 */
function authorizeInstagram(_context, url, state) {
  const clientId = url.searchParams.get("client_id");
  const redirectUri = url.searchParams.get("redirect_uri");
  const oauthState = url.searchParams.get("state");
  const codeChallenge = url.searchParams.get("code_challenge");
  const codeChallengeMethod = url.searchParams.get("code_challenge_method");

  if (!clientId || !redirectUri || !codeChallenge || codeChallengeMethod !== "S256") {
    return buildValidatedJsonResponse(400, state.spec, "GraphErrorResponse", {
      error: {
        message: "Missing required OAuth query parameters",
        type: "OAuthException",
        code: 100,
        is_transient: false,
      },
    });
  }

  const callbackUrl = new URL(redirectUri);
  const code = `mock_ig_auth_code_${oauthState ?? "e2e"}`;
  state.pkceChallenges.set(code, codeChallenge);
  callbackUrl.searchParams.set("code", code);
  if (oauthState) {
    callbackUrl.searchParams.set("state", oauthState);
  }

  return new Response(null, {
    status: 302,
    headers: { location: callbackUrl.toString() },
  });
}

/**
 * 短期アクセストークン交換エンドポイント（`POST /oauth/access_token`）。
 * フォーム送信された `code` と PKCE `code_verifier` を SHA-256 検証し、短期トークンを返す。
 *
 * @param {import("openapi-backend").Context} _context - `openapi-backend` のリクエストコンテキスト
 * @param {Request} request - 受信した Web 標準リクエスト
 * @param {{ spec: Record<string, any>; pkceChallenges: Map<string, string> }} state - モックサーバー共有状態
 * @returns {Promise<Response>} 200 `OAuthShortTokenResponse` または 400 `GraphErrorResponse`
 */
async function exchangeShortLivedToken(_context, request, state) {
  const bodyText = await request.text();
  const params = new URLSearchParams(bodyText);
  const code = params.get("code");
  const codeVerifier = params.get("code_verifier");

  const expectedCodeChallenge = code ? state.pkceChallenges.get(code) : undefined;
  const actualCodeChallenge = codeVerifier
    ? createHash("sha256").update(codeVerifier).digest("base64url")
    : undefined;
  if (!code || !expectedCodeChallenge || actualCodeChallenge !== expectedCodeChallenge) {
    return buildValidatedJsonResponse(400, state.spec, "GraphErrorResponse", {
      error: {
        message: "Invalid authorization code or PKCE verifier",
        type: "OAuthException",
        code: 100,
        is_transient: false,
      },
    });
  }
  state.pkceChallenges.delete(code);

  return buildValidatedJsonResponse(200, state.spec, "OAuthShortTokenResponse", {
    access_token: "mock_short_lived_token_e2e",
    user_id: "17841400000001",
    token_type: "bearer",
    expires_in: 3600,
  });
}

/**
 * 長期アクセストークン交換エンドポイント（`GET /access_token`）。
 * `grant_type=ig_exchange_token` と短期トークンを検証し、長期トークンを返す。
 *
 * @param {import("openapi-backend").Context} _context - `openapi-backend` のリクエストコンテキスト
 * @param {URL} url - パース済みリクエスト URL
 * @param {{ spec: Record<string, any> }} state - モックサーバー共有状態
 * @returns {Response} 200 `OAuthLongTokenResponse` または 400 `GraphErrorResponse`
 */
function exchangeLongLivedToken(_context, url, state) {
  const grantType = url.searchParams.get("grant_type");
  const shortToken = url.searchParams.get("access_token");

  if (grantType !== "ig_exchange_token" || !shortToken) {
    return buildValidatedJsonResponse(400, state.spec, "GraphErrorResponse", {
      error: {
        message: "Invalid grant_type or missing access_token",
        type: "OAuthException",
        code: 100,
        is_transient: false,
      },
    });
  }

  return buildValidatedJsonResponse(200, state.spec, "OAuthLongTokenResponse", {
    access_token: "mock_long_lived_token_e2e",
    token_type: "bearer",
    expires_in: 5184000,
  });
}

/**
 * 認証済みユーザープロフィール取得エンドポイント（`GET /me`）。
 * `fields` に `profile_picture_url` が含まれる場合はモックアバター URL（`no_avatar_token` 時を除く）を付与する。
 *
 * @param {import("openapi-backend").Context} _context - `openapi-backend` のリクエストコンテキスト
 * @param {URL} url - パース済みリクエスト URL
 * @param {{ spec: Record<string, any> }} state - モックサーバー共有状態
 * @returns {Response} 200 `GraphUserProfile` または 400 `GraphErrorResponse`
 */
function getInstagramProfile(_context, url, state) {
  const accessToken = url.searchParams.get("access_token");
  if (!accessToken || accessToken === "invalid_token") {
    return buildValidatedJsonResponse(400, state.spec, "GraphErrorResponse", {
      error: {
        message: "Invalid OAuth access token.",
        type: "OAuthException",
        code: 190,
        is_transient: false,
        fbtrace_id: "mock-trace-auth",
      },
    });
  }

  const requestedFields = (url.searchParams.get("fields") ?? "")
    .split(",")
    .map((field) => field.trim());
  const profilePayload = {
    id: "17841400000001",
    username: "e2e_creator",
    ...(requestedFields.includes("profile_picture_url") && accessToken !== "no_avatar_token"
      ? { profile_picture_url: `${url.origin}/mock-avatar.svg` }
      : {}),
  };

  return buildValidatedJsonResponse(200, state.spec, "GraphUserProfile", profilePayload);
}

/**
 * ユーザー投稿一覧取得エンドポイント（`GET /me/media`）。
 * `since` / `until` による期間絞り込みおよび `limit` / `after` によるカーソルページングを実行する。
 *
 * @param {import("openapi-backend").Context} _context - `openapi-backend` のリクエストコンテキスト
 * @param {URL} url - パース済みリクエスト URL
 * @param {{ spec: Record<string, any>; mediaItems: ReturnType<typeof buildDeterministicMockMedia> }} state - モックサーバー共有状態
 * @returns {Response} 200 `GraphMediaListResponse` または 400 `GraphErrorResponse`
 */
function listInstagramMedia(_context, url, state) {
  const accessToken = url.searchParams.get("access_token");
  const fields = url.searchParams.get("fields");

  if (!accessToken || accessToken === "invalid_token") {
    return buildValidatedJsonResponse(400, state.spec, "GraphErrorResponse", {
      error: {
        message: "Invalid OAuth access token.",
        type: "OAuthException",
        code: 190,
        is_transient: false,
        fbtrace_id: "mock-trace-media-auth",
      },
    });
  }

  if (!fields) {
    return buildValidatedJsonResponse(400, state.spec, "GraphErrorResponse", {
      error: {
        message: "Missing fields parameter",
        type: "OAuthException",
        code: 100,
        is_transient: false,
      },
    });
  }

  const rawLimit = url.searchParams.get("limit");
  const limit = rawLimit ? Math.min(Math.max(1, Number(rawLimit)), 100) : 25;
  const sinceSec = url.searchParams.get("since")
    ? Number(url.searchParams.get("since"))
    : undefined;
  const untilSec = url.searchParams.get("until")
    ? Number(url.searchParams.get("until"))
    : undefined;
  const afterCursor = url.searchParams.get("after");

  const filtered = state.mediaItems.filter((item) => {
    const sec = Math.floor(new Date(item.timestamp).getTime() / 1000);
    if (sinceSec !== undefined && Number.isFinite(sinceSec) && sec < sinceSec) {
      return false;
    }
    if (untilSec !== undefined && Number.isFinite(untilSec) && sec > untilSec) {
      return false;
    }
    return true;
  });

  const startIndex = afterCursor ? Number(afterCursor) : 0;
  const safeStart = Number.isInteger(startIndex) && startIndex >= 0 ? startIndex : 0;
  const pageData = filtered.slice(safeStart, safeStart + limit);
  const nextIndex = safeStart + pageData.length;

  /** @type {{ data: typeof pageData; paging?: { cursors: { after: string }; next: string } }} */
  const payload = { data: pageData };

  if (nextIndex < filtered.length && pageData.length > 0) {
    const nextUrl = new URL(url.toString());
    nextUrl.searchParams.set("after", String(nextIndex));
    payload.paging = {
      cursors: { after: String(nextIndex) },
      next: nextUrl.toString(),
    };
  }

  return buildValidatedJsonResponse(200, state.spec, "GraphMediaListResponse", payload);
}

/**
 * `openapi-backend` のリクエスト検証失敗（必須クエリ欠落・形式不正）を Meta 互換 `GraphErrorResponse` へ変換する。
 *
 * @param {import("openapi-backend").Context} context - `openapi-backend` のリクエストコンテキスト
 * @param {URL} url - パース済みリクエスト URL
 * @param {{ spec: Record<string, any> }} state - モックサーバー共有状態
 * @returns {Response} 400 `GraphErrorResponse`
 */
function handleValidationFail(context, url, state) {
  const errors = context.validation?.errors ?? [];
  const missingAccessToken =
    (url.pathname === "/me" || url.pathname === "/me/media") &&
    errors.some((err) => err.params?.missingProperty === "access_token");
  const detail = errors.map((err) => err.message ?? "Invalid request").join("; ");

  return buildValidatedJsonResponse(400, state.spec, "GraphErrorResponse", {
    error: {
      message: missingAccessToken
        ? "Invalid OAuth access token."
        : detail || "Invalid request parameters",
      type: "OAuthException",
      code: missingAccessToken ? 190 : 100,
      is_transient: false,
      ...(missingAccessToken ? { fbtrace_id: "mock-trace-auth" } : {}),
    },
  });
}

/**
 * OpenAPI 仕様に未定義のパス・メソッドへのリクエストに対して 404 `GraphErrorResponse` を返す。
 *
 * @param {import("openapi-backend").Context} _context - `openapi-backend` のリクエストコンテキスト
 * @param {Request} request - 受信した Web 標準リクエスト
 * @param {URL} url - パース済みリクエスト URL
 * @param {{ spec: Record<string, any> }} state - モックサーバー共有状態
 * @returns {Response} 404 `GraphErrorResponse`
 */
function handleNotFound(_context, request, url, state) {
  return buildValidatedJsonResponse(404, state.spec, "GraphErrorResponse", {
    error: {
      message: `Unknown mock endpoint: ${request.method} ${url.pathname}`,
      type: "IGApiException",
      code: 100,
      is_transient: false,
    },
  });
}

/**
 * URL クエリパラメータを `openapi-backend` が期待するキー・値オブジェクトへ変換する。
 *
 * @param {URLSearchParams} searchParams - URL クエリパラメータ
 * @returns {Record<string, string>} クエリマップ
 */
function toQueryRecord(searchParams) {
  /** @type {Record<string, string>} */
  const query = {};
  for (const [key, value] of searchParams.entries()) {
    query[key] = value;
  }
  return query;
}

/**
 * Instagram OAuth & Graph API の OpenAPI 3.1 契約を実装する
 * fetch 互換の `(request: Request) => Promise<Response>` ハンドラを生成する。
 *
 * @param {{ baseDate?: Date }} [options] - モックデータ生成時の基準日時オプション
 * @returns {(request: Request) => Promise<Response>} Web 標準 `Request` を処理するハンドラ関数
 */
export function createMockInstagramHandler(options = {}) {
  const spec = loadInstagramOpenApiSpec();
  const state = {
    spec,
    mediaItems: buildDeterministicMockMedia(options.baseDate),
    pkceChallenges: new Map(),
  };

  const api = new OpenAPIBackend({
    definition: /** @type {import("openapi-backend").Document} */ (spec),
    validate: true,
    coerceTypes: true,
    ajvOpts: { allErrors: true, strict: false },
    /**
     * `openapi-backend` 内部 Ajv へ `ajv-formats` を登録し、`uri` / `date-time` 検証を有効化する。
     *
     * @param {import("ajv").default} ajv - `openapi-backend` が保持する Ajv インスタンス
     * @returns {import("ajv").default} 拡張済み Ajv インスタンス
     */
    customizeAjv: (ajv) => {
      addFormats(ajv);
      return ajv;
    },
    handlers: {
      authorizeInstagram: (context, _request, url) => authorizeInstagram(context, url, state),
      exchangeShortLivedToken: (context, request) =>
        exchangeShortLivedToken(context, request, state),
      exchangeLongLivedToken: (context, _request, url) =>
        exchangeLongLivedToken(context, url, state),
      getInstagramProfile: (context, _request, url) => getInstagramProfile(context, url, state),
      listInstagramMedia: (context, _request, url) => listInstagramMedia(context, url, state),
      validationFail: (context, _request, url) => handleValidationFail(context, url, state),
      notFound: (context, request, url) => handleNotFound(context, request, url, state),
      notImplemented: (context, request, url) => handleNotFound(context, request, url, state),
    },
    securityHandlers: {
      instagramAccessToken: (context) => Boolean(context.request.query?.access_token),
    },
  });

  const apiReady = api.init();

  return async function handleMockInstagramRequest(request) {
    const url = new URL(request.url);
    const utilityResponse = handleUtilityRequest(request, url, spec);
    if (utilityResponse) {
      return utilityResponse;
    }

    await apiReady;
    /** @type {Record<string, string>} */
    const headers = {};
    request.headers.forEach((value, key) => {
      headers[key] = value;
    });

    return api.handleRequest(
      {
        method: request.method,
        path: url.pathname,
        query: toQueryRecord(url.searchParams),
        headers,
      },
      request,
      url,
    );
  };
}

/**
 * Node HTTP リクエストボディ全体を UTF-8 文字列として読み取る。
 *
 * @param {http.IncomingMessage} req - Node HTTP リクエストストリーム
 * @returns {Promise<string>} リクエストボディ全体の UTF-8 文字列
 */
function readNodeBody(req) {
  return new Promise((resolve, reject) => {
    /** @type {Buffer[]} */
    const chunks = [];
    req.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/**
 * `createMockInstagramHandler` をラップする `node:http` サーバーを生成する。
 *
 * @param {{ baseDate?: Date; baseUrl?: string }} [options] - モックデータ基準日時および公開ベース URL オプション
 */
export function createMockInstagramServer(options = {}) {
  const handler = createMockInstagramHandler({ baseDate: options.baseDate });

  return http.createServer(async (req, res) => {
    try {
      const host = req.headers.host ?? "127.0.0.1:4010";
      const origin = options.baseUrl ?? `http://${host}`;
      const fullUrl = new URL(req.url ?? "/", origin).toString();
      const method = req.method ?? "GET";
      const body = method !== "GET" && method !== "HEAD" ? await readNodeBody(req) : undefined;

      const webRes = await handler(
        new Request(fullUrl, {
          method,
          headers: /** @type {Record<string, string>} */ (req.headers),
          body,
        }),
      );

      /** @type {Record<string, string>} */
      const responseHeaders = {};
      webRes.headers.forEach((val, key) => {
        responseHeaders[key] = val;
      });
      res.writeHead(webRes.status, responseHeaders);
      const resText = await webRes.text();
      res.end(resText);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      res.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: { message } }));
    }
  });
}

const isMain = process.argv[1] != null && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const port = Number(process.env.MOCK_INSTAGRAM_PORT ?? 4010);
  const host = process.env.MOCK_INSTAGRAM_HOST ?? "127.0.0.1";
  const server = createMockInstagramServer();

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  server.listen(port, host, () => {
    console.log(`Mock Instagram OpenAPI server listening on http://${host}:${port}`);
  });
}
