/**
 * @file Vitest Medium（Browser Mode / Chromium）用の MSW Service Worker 共通インスタンス。
 *
 * ブラウザバンドルへ Node 依存（`node:fs` / `node:crypto`）を混入させないため、
 * `scripts/mock-instagram-server.mjs` は import しない。
 */
import { setupWorker } from "msw/browser";

/**
 * Vitest Medium ブラウザテスト全体で共有する MSW Worker インスタンス。
 */
export const mswWorker = setupWorker();

/**
 * Browser Mode における MSW ハンドラ未一致リクエストを処理するポリシー関数。
 * 未ハンドルの `/api/` 呼び出しはエラー検知し、Vite モジュールや静的アセットは素通しする。
 *
 * @param args - MSW v3 `onUnhandledFrame` コールバック引数
 */
export function handleMediumUnhandledFrame({
  frame,
  defaults,
}: {
  frame: { protocol: string; data: unknown };
  defaults: { error: () => void; warn: () => void };
}): void {
  if (frame.protocol !== "http") {
    return;
  }
  const request = (frame.data as { request?: Request } | undefined)?.request;
  if (!request) {
    return;
  }
  const pathname = new URL(request.url).pathname;
  if (pathname.startsWith("/api/")) {
    defaults.error();
  }
}
