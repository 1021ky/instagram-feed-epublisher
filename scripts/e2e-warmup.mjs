/**
 * @file Playwright E2E 実行前に `next dev` の全テスト対象ルートを順次ウォームアップする globalSetup。
 *
 * `pnpm clean` 直後の空の `.next-e2e` に対して複数ワーカーが並列に未コンパイルルートへアクセスすると、
 * 単一 `next dev` プロセスのオンデマンドコンパイルが輻輳して初回応答が 5 秒を超えることがあるため、
 * ワーカー起動前に各ページ・API Route Handler を 1 回ずつ順次コンパイルさせておく。
 */

/** デフォルトの Playwright 対象ベース URL */
export const DEFAULT_E2E_BASE_URL = "http://localhost:3100";

/** ウォームアップ対象のページおよび API Route Handler パス一覧 */
export const E2E_WARMUP_PATHS = [
  "/",
  "/privacy",
  "/terms",
  "/data-deletion",
  "/privacy/en",
  "/api/auth/get-session",
  "/api/instagram/hashtags",
  "/api/instagram/media",
  "/api/epub",
  "/api/epub/demo",
  "/api/user/delete",
];

/**
 * Playwright 設定と環境変数からウォームアップ対象のベース URL を解決する。
 *
 * @param {import("@playwright/test").FullConfig | undefined} config - Playwright 解決済み設定
 * @param {Record<string, string | undefined>} [env] - 環境変数オブジェクト
 * @returns {string} 解決されたベース URL
 */
export function resolveWarmupBaseUrl(config, env = process.env) {
  return config?.projects?.[0]?.use?.baseURL ?? env.PLAYWRIGHT_BASE_URL ?? DEFAULT_E2E_BASE_URL;
}

/**
 * 指定された全ルートを順次リクエストしてオンデマンドコンパイルを完了させる。
 *
 * 認証必須 API の `401` や POST 専用 API への GET に伴う `405` はコンパイル完了済みかつ想定内の応答として許容し、
 * `5xx` 応答時のみサーバー異常として失敗させる。
 *
 * @param {{
 *   baseURL: string;
 *   paths?: readonly string[];
 *   fetchImpl?: typeof fetch;
 * }} options - ウォームアップ実行オプション
 * @returns {Promise<void>}
 */
export async function warmupRoutes({ baseURL, paths = E2E_WARMUP_PATHS, fetchImpl = fetch }) {
  for (const routePath of paths) {
    const targetUrl = new URL(routePath, baseURL);
    const response = await fetchImpl(targetUrl);
    await response.body?.cancel();
    if (response.status >= 500) {
      throw new Error(`E2E warmup failed for ${targetUrl.href}: HTTP ${response.status}`);
    }
  }
}

/**
 * Playwright `globalSetup` エントリポイント。
 *
 * @param {import("@playwright/test").FullConfig} config - Playwright 解決済み設定
 * @returns {Promise<void>}
 */
export default async function globalSetup(config) {
  const baseURL = resolveWarmupBaseUrl(config);
  await warmupRoutes({ baseURL });
}
