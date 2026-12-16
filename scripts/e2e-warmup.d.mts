import type { FullConfig } from "@playwright/test";

/** デフォルトの Playwright 対象ベース URL */
export const DEFAULT_E2E_BASE_URL: string;

/** ウォームアップ対象のページおよび API Route Handler パス一覧 */
export const E2E_WARMUP_PATHS: readonly string[];

/** Playwright 設定と環境変数からウォームアップ対象のベース URL を解決する */
export function resolveWarmupBaseUrl(
  config: FullConfig | undefined,
  env?: Record<string, string | undefined>,
): string;

/** 指定された全ルートを順次リクエストしてオンデマンドコンパイルを完了させる */
export function warmupRoutes(options: {
  baseURL: string;
  paths?: readonly string[];
  fetchImpl?: typeof fetch;
}): Promise<void>;

/** Playwright globalSetup エントリポイント */
export default function globalSetup(config: FullConfig): Promise<void>;
