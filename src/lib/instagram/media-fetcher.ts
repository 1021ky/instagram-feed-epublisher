/**
 * @file Instagram CDN から画像バイナリを取得する境界モジュール。
 */
import { mapWithConcurrency } from "@/lib/internal/concurrency";
import { getLogger } from "@/lib/logger";
import { resolveMediaDisplayUrl } from "./media-resolver";
import type { InstagramMedia } from "./types";

const logger = getLogger("instagram.media-fetcher");

/**
 * Instagram CDN メディア取得時の同時接続数上限。
 */
export const INSTAGRAM_MEDIA_FETCH_CONCURRENCY = 5;

/** Instagram メディアのバイナリを取得する依存ポート型。 */
export type FetchMediaBinaries = (items: readonly InstagramMedia[]) => Promise<Buffer[]>;

/**
 * 投稿から画像取得に使う URL を解決し、取得不可なら例外を送出します。
 */
function resolveMediaUrlOrThrow(item: InstagramMedia): string {
  const url = resolveMediaDisplayUrl(item);
  if (!url) {
    logger.error("Media image URL not found", {
      itemId: item.id,
      mediaType: item.media_type,
    });
    throw new Error(`画像のURLが見つかりません: ${item.id}`);
  }
  return url;
}

/**
 * Instagram 投稿 1 件の画像バイナリを取得します。
 */
export async function fetchMediaBinary(item: InstagramMedia): Promise<Buffer> {
  const url = resolveMediaUrlOrThrow(item);
  const response = await fetch(url);

  if (!response.ok) {
    logger.error("Media image fetch failed", {
      itemId: item.id,
      status: response.status,
    });
    throw new Error(`画像の取得に失敗しました: ${response.status}`);
  }

  return Buffer.from(await response.arrayBuffer());
}

/**
 * 複数投稿の画像バイナリを同時接続数上限付きで並列取得し、入力順で返します。
 */
export async function fetchMediaBinaries(items: readonly InstagramMedia[]): Promise<Buffer[]> {
  logger.debug("Fetching media binaries", {
    itemCount: items.length,
    concurrency: INSTAGRAM_MEDIA_FETCH_CONCURRENCY,
  });

  return mapWithConcurrency(items, INSTAGRAM_MEDIA_FETCH_CONCURRENCY, fetchMediaBinary);
}
