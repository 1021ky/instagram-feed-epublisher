/**
 * @file Instagram フィード取得およびハッシュタグ候補集計のアプリケーションサービス。
 */
import { applyFeedFilter } from "@/lib/instagram/filter-service";
import { fetchGraphMedia, HASHTAG_SCAN_FIELDS } from "@/lib/instagram/graph-client";
import { extractHashtagsFromPosts } from "@/lib/instagram/hashtag-service";
import type { FeedFilter, HashtagSuggestion, InstagramMedia } from "@/lib/instagram/types";

/** ハッシュタグ候補集計のために直近からスキャンする最大投稿数 */
export const HASHTAG_SCAN_MAX_POSTS = 100;

/**
 * 認証済みユーザーの Instagram 投稿を取得し、指定条件で絞り込み・並び替えを行う。
 */
export async function fetchFilteredInstagramMedia(params: {
  accessToken: string;
  filter: FeedFilter;
}): Promise<{ items: InstagramMedia[]; totalCount: number }> {
  const { accessToken, filter } = params;
  const items = await fetchGraphMedia(accessToken, { filter });
  const filtered = applyFeedFilter(items, filter);

  return {
    items: filtered,
    totalCount: items.length,
  };
}

/**
 * 認証済みユーザーの直近投稿からハッシュタグ候補を集計して返す。
 */
export async function fetchHashtagSuggestionsForUser(params: {
  accessToken: string;
  limit: number;
}): Promise<{ hashtags: HashtagSuggestion[]; scannedPosts: number }> {
  const { accessToken, limit } = params;
  const items = await fetchGraphMedia(accessToken, {
    maxScanItems: HASHTAG_SCAN_MAX_POSTS,
    pageLimit: HASHTAG_SCAN_MAX_POSTS,
    fields: HASHTAG_SCAN_FIELDS,
    filter: {
      maxCount: HASHTAG_SCAN_MAX_POSTS,
    },
  });

  const hashtags = extractHashtagsFromPosts(items, { limit });
  return {
    hashtags,
    scannedPosts: items.length,
  };
}
