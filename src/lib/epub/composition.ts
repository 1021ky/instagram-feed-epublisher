/**
 * @file EPUB 生成ユースケースの Composition Root（通常・デモ別の具象依存を配線する）。
 */
import { sampleDemoFeedData } from "@/lib/demo";
import {
  fetchAuthorAvatarBinary,
  fetchFilteredInstagramMedia,
  fetchMediaBinaries,
} from "@/lib/instagram/index.server";
import { type EpubGenerationResult, generateEpub } from "./epub-generation-service";
import type { NormalizedEpubRequest } from "./epub-request.schema";

/**
 * デモ用アバターの `data:` URL（Base64 または URL エンコード）をバイナリ Buffer へデコードする。
 */
function decodeDataUrlToBuffer(dataUrl: string): Buffer | null {
  const commaIndex = dataUrl.indexOf(",");
  if (!dataUrl.startsWith("data:") || commaIndex === -1) {
    return null;
  }
  const header = dataUrl.slice(0, commaIndex);
  const body = dataUrl.slice(commaIndex + 1);
  if (header.includes(";base64")) {
    return Buffer.from(body, "base64");
  }
  return Buffer.from(decodeURIComponent(body), "utf8");
}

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
    fetchAuthorAvatar: () => fetchAuthorAvatarBinary(accessToken),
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
    fetchAuthorAvatar: async () => decodeDataUrlToBuffer(sampleDemoFeedData.avatarUrl),
    tempPrefix: "epub-demo-",
  });
}
