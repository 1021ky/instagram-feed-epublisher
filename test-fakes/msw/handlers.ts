/**
 * @file 外部 Meta (Instagram) OAuth / Graph API の MSW デフォルトハンドラ定義。
 *
 * Playwright E2E テストと同一の `createMockInstagramHandler` を再利用し、
 * Vitest Small（Node）テストでも外部 Meta API モックの実装を 1 箇所に統一する。
 *
 * ほとんどの単体テストが `openapi-backend` / `ajv` を読み込まずに高速起動できるよう、
 * 実際に Meta API へリクエストが飛んだ初回のみ動的 import で初期化する。
 */
import { http, type HttpHandler } from "msw";

/** MSW デフォルトハンドラの対象とする外部 Meta OAuth / Graph API オリジン一覧 */
const META_API_ORIGIN_PATTERNS = [
  "https://graph.instagram.com/*",
  "https://api.instagram.com/*",
  "https://www.instagram.com/*",
  "http://127.0.0.1:4010/*",
] as const;

/**
 * `createMockInstagramHandler` をラップした外部 Meta API 用 MSW デフォルトハンドラ群を生成する。
 *
 * @param options - モック投稿データの基準日時オプション
 * @returns MSW `setupServer` / `server.use` へ渡せるハンドラ配列
 */
export function createMetaApiDefaultHandlers(options?: { baseDate?: Date }): HttpHandler[] {
  let handlerPromise: Promise<(request: Request) => Promise<Response>> | undefined;

  /** 初回アクセス時のみモックハンドラを動的 import して初期化する */
  const resolveHandler = (): Promise<(request: Request) => Promise<Response>> => {
    handlerPromise ??= import("../../scripts/mock-instagram-server.mjs").then((mod) =>
      mod.createMockInstagramHandler(options),
    );
    return handlerPromise;
  };

  return META_API_ORIGIN_PATTERNS.map((pattern) =>
    http.all(pattern, async ({ request }) => {
      const handler = await resolveHandler();
      return handler(request.clone());
    }),
  );
}

/**
 * Vitest Small（Node）テスト全体で既定登録する外部 Meta API ハンドラ群。
 */
export const defaultMetaApiHandlers: HttpHandler[] = createMetaApiDefaultHandlers();
