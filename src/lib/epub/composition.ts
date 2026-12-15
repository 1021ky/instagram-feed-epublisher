/**
 * @file EPUB 生成ユースケースの Composition Root（通常・デモ別の具象依存を配線する）。
 */
import { sampleDemoFeedData } from "@/lib/demo";
import { fetchMediaBinaries, fetchFilteredInstagramMedia } from "@/lib/instagram/index.server";
import { type EpubGenerationResult, generateEpub } from "./epub-generation-service";
import type { NormalizedEpubRequest } from "./epub-request.schema";

/**
 * 認証済みユーザーの Instagram Graph API をデータ取得元として配線し、EPUB バイナリを生成します。
 *
 * @param accessToken - Instagram Graph API 呼び出しに使用するアクセストークン
 * @param payload - 検証・正規化済みの EPUB 生成リクエスト
 * @returns 生成された EPUB バイナリと収録投稿件数
 */
export function generateFeedEpub(
  accessToken: string,
  payload: NormalizedEpubRequest,
): Promise<EpubGenerationResult> {
  return generateEpub(payload, {
    fetchItems: async (filter) =>
      (await fetchFilteredInstagramMedia({ accessToken, filter })).items,
    fetchMediaBinaries,
    tempPrefix: "epub-",
  });
}

/**
 * 同梱のサーバー側デモデータ正本（`sampleDemoFeedData.posts`）をデータ取得元として配線し、
 * デモ用 EPUB バイナリを生成します。
 *
 * @param payload - 検証・正規化済みの EPUB 生成リクエスト
 * @returns 生成されたデモ用 EPUB バイナリと収録投稿件数
 */
export function generateDemoEpub(payload: NormalizedEpubRequest): Promise<EpubGenerationResult> {
  return generateEpub(payload, {
    fetchItems: async () => sampleDemoFeedData.posts,
    fetchMediaBinaries,
    tempPrefix: "epub-demo-",
  });
}
