/**
 * @file InstagramおよびEPUB向けクライアントAPIラッパー。
 */
import type { CoverThemeId, EpubSortOrder } from "@/types/ui";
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
 * EPUBメタデータのペイロード。
 */
export type EpubMetadata = {
  title: string;
  author: string;
  contact: string;
  instagramUrl: string;
  subtitle?: string;
  coverTheme?: CoverThemeId;
};

/**
 * EPUB生成リクエストのペイロード。
 */
export type EpubRequest = {
  demoMode?: boolean;
  filter: FeedFilter;
  metadata: EpubMetadata;
  coverTheme?: CoverThemeId;
  sortOrder?: EpubSortOrder;
  chapterTitleTemplate?: string;
  timeZone?: string;
  selectedMediaIds?: string[];
  excludedMediaIds?: string[];
  selectedCarouselChildren?: Record<string, string[]>;
  items?: InstagramMedia[];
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

  const url = `/api/instagram/media?${params.toString()}`;

  const response = await fetch(url, {
    credentials: "include",
  });

  if (!response.ok) {
    const errorText = await response.text();
    let errorMessage = errorText;
    try {
      const errorJson = JSON.parse(errorText);
      errorMessage = errorJson.error ?? errorText;
    } catch {
      // JSONでない場合はレスポンステキストをそのまま使う
    }
    throw new Error(`フィード取得に失敗しました: ${response.status} - ${errorMessage}`);
  }

  const payload = (await response.json()) as { items: InstagramMedia[] };
  return payload.items ?? [];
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
    const errorText = await response.text();
    let errorMessage = errorText;
    try {
      const errorJson = JSON.parse(errorText) as { error?: string };
      errorMessage = errorJson.error ?? errorText;
    } catch {
      // JSONでない場合はレスポンステキストをそのまま使う
    }
    throw new Error(`ハッシュタグ候補の取得に失敗しました: ${response.status} - ${errorMessage}`);
  }

  const payload = (await response.json()) as {
    hashtags?: HashtagSuggestion[];
    scannedPosts?: number;
  };
  return payload.hashtags ?? [];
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
    const errorText = await response.text();
    let errorMessage = errorText;
    try {
      const errorJson = JSON.parse(errorText);
      errorMessage = errorJson.error ?? errorText;
    } catch {
      // JSONでない場合はレスポンステキストをそのまま使う
    }
    throw new Error(`EPUB生成に失敗しました: ${response.status} - ${errorMessage}`);
  }

  return response.blob();
}
