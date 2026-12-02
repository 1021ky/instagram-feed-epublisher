import { beforeEach, describe, expect, it, vi } from "vitest";
import type { InstagramMedia } from "@/lib/instagram/types";

vi.mock("@/lib/instagram/graph-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/instagram/graph-client")>();
  return {
    ...actual,
    fetchGraphMedia: vi.fn(),
  };
});

import { fetchGraphMedia, HASHTAG_SCAN_FIELDS } from "@/lib/instagram/graph-client";
import {
  fetchFilteredInstagramMedia,
  fetchHashtagSuggestionsForUser,
  HASHTAG_SCAN_MAX_POSTS,
} from "@/lib/instagram/media-feed-service";

/** フィード絞り込みおよびハッシュタグ集計を検証するためのサンプル投稿配列 */
const samplePosts: InstagramMedia[] = [
  {
    id: "post-1",
    caption: "#100日チャレンジ #京都カフェ Day 1",
    permalink: "https://www.instagram.com/p/post1/",
    timestamp: "2026-10-10T10:00:00.000Z",
  },
  {
    id: "post-2",
    caption: "#100日チャレンジ Day 2",
    permalink: "https://www.instagram.com/p/post2/",
    timestamp: "2026-10-12T10:00:00.000Z",
  },
];

describe("Instagram フィード取得・ハッシュタグ集計サービス (media-feed-service)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchGraphMedia).mockResolvedValue(samplePosts);
  });

  it("fetchFilteredInstagramMedia が取得結果を絞り込み・並び替えて返却すること", async () => {
    const result = await fetchFilteredInstagramMedia({
      accessToken: "token",
      filter: { hashtag: "京都カフェ", maxCount: 10, sortOrder: "asc" },
    });

    expect(fetchGraphMedia).toHaveBeenCalledWith("token", {
      filter: { hashtag: "京都カフェ", maxCount: 10, sortOrder: "asc" },
    });
    expect(result.totalCount).toBe(2);
    expect(result.items.map((item) => item.id)).toEqual(["post-1"]);
  });

  it("fetchHashtagSuggestionsForUser がスキャン上限・軽量フィールド指定で集計結果を返すこと", async () => {
    const result = await fetchHashtagSuggestionsForUser({
      accessToken: "token",
      limit: 1,
    });

    expect(fetchGraphMedia).toHaveBeenCalledWith("token", {
      maxScanItems: HASHTAG_SCAN_MAX_POSTS,
      pageLimit: HASHTAG_SCAN_MAX_POSTS,
      fields: HASHTAG_SCAN_FIELDS,
      filter: { maxCount: HASHTAG_SCAN_MAX_POSTS },
    });
    expect(result.scannedPosts).toBe(2);
    expect(result.hashtags).toEqual([
      {
        tag: "100日チャレンジ",
        count: 2,
        lastUsedAt: "2026-10-12T10:00:00.000Z",
      },
    ]);
  });
});
