/**
 * @file InstagramおよびEPUB向けクライアントAPIラッパー。
 */
import {
  extractApiErrorDetail,
  formatApiErrorMessage,
  parseValidatedJsonResponse,
} from "@/lib/client/api-client";
import type { EpubDemoRequestBody, EpubRequestBody } from "@/lib/epub/epub-request.schema";
import {
  InstagramHashtagsResponseSchema,
  InstagramMediaResponseSchema,
} from "@/lib/instagram/instagram-api.schema";
import type {
  FeedFilter,
  HashtagSuggestion,
  InstagramMedia,
  InstagramMediaChild,
  InstagramMediaType,
} from "@/lib/instagram/types";

export type {
  FeedFilter,
  HashtagSuggestion,
  InstagramMedia,
  InstagramMediaChild,
  InstagramMediaType,
};

/**
 * EPUBメタデータのペイロード（`EpubRequestBodySchema` の入力型から導出）。
 */
export type EpubMetadata = EpubRequestBody["metadata"];

/**
 * EPUB生成リクエストのペイロード（`EpubRequestBodySchema` / `EpubDemoRequestBodySchema` の入力型から導出）。
 */
export type EpubRequest = EpubRequestBody &
  Pick<EpubDemoRequestBody, "items"> & {
    demoMode?: boolean;
  };

/**
 * バックエンドから絞り込み済みのInstagramメディアを取得します。
 */
export async function fetchInstagramFeed(filter: FeedFilter): Promise<InstagramMedia[]> {
  const params = new URLSearchParams({
    maxCount: String(filter.maxCount),
  });
  if (filter.hashtag) params.set("hashtag", filter.hashtag);
  if (filter.startDate) params.set("startDate", filter.startDate);
  if (filter.endDate) params.set("endDate", filter.endDate);
  if (filter.sortOrder) params.set("sortOrder", filter.sortOrder);

  const response = await fetch(`/api/instagram/media?${params.toString()}`, {
    credentials: "include",
  });

  if (!response.ok) {
    const detail = await extractApiErrorDetail(response);
    throw new Error(formatApiErrorMessage("フィード取得に失敗しました", response.status, detail));
  }

  const payload = await parseValidatedJsonResponse(
    response,
    InstagramMediaResponseSchema,
    "フィード取得に失敗しました",
  );
  return payload.items;
}

/**
 * バックエンドから直近投稿のハッシュタグ候補一覧を取得します。
 */
export async function fetchHashtagSuggestions(limit = 20): Promise<HashtagSuggestion[]> {
  const params = new URLSearchParams({
    limit: String(limit),
  });
  const response = await fetch(`/api/instagram/hashtags?${params.toString()}`, {
    credentials: "include",
  });

  if (!response.ok) {
    const detail = await extractApiErrorDetail(response);
    throw new Error(
      formatApiErrorMessage("ハッシュタグ候補の取得に失敗しました", response.status, detail),
    );
  }

  const payload = await parseValidatedJsonResponse(
    response,
    InstagramHashtagsResponseSchema,
    "ハッシュタグ候補の取得に失敗しました",
  );
  return payload.hashtags;
}

/**
 * バックエンドへEPUB生成をリクエストします。
 */
export async function requestEpub(request: EpubRequest): Promise<Blob> {
  const response = await fetch(request.demoMode ? "/api/epub/demo" : "/api/epub", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
    body: JSON.stringify(request),
  });

  if (!response.ok) {
    const detail = await extractApiErrorDetail(response);
    throw new Error(formatApiErrorMessage("EPUB生成に失敗しました", response.status, detail));
  }

  return response.blob();
}
