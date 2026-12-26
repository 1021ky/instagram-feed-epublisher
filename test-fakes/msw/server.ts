/**
 * @file Vitest Small（Node 環境）用の MSW サーバー共通インスタンス。
 */
import { setupServer } from "msw/node";
import { defaultMetaApiHandlers } from "./handlers";

/**
 * Vitest Small テスト全体で共有する MSW サーバーインスタンス。
 */
export const mswServer = setupServer(...defaultMetaApiHandlers);

/**
 * MSW ハンドラ未一致リクエストを処理するポリシー関数。
 * デモ EPUB 生成で参照する `data:` URL は素通しし、それ以外の予期しない外部通信はエラーとして検知する。
 *
 * @param args - MSW v3 `onUnhandledFrame` コールバック引数
 */
export function handleSmallUnhandledFrame({
  frame,
  defaults,
}: {
  frame: { protocol: string; data: unknown };
  defaults: { error: () => void; warn: () => void };
}): void {
  if (frame.protocol === "http") {
    const request = (frame.data as { request?: Request } | undefined)?.request;
    if (request?.url.startsWith("data:")) {
      return;
    }
  }
  defaults.error();
}
