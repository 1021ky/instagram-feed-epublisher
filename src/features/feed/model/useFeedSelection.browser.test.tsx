import { describe, expect, it } from "vitest";
import { renderHook } from "vitest-browser-react";
import type { EpubSortOrder, FeedPostItem } from "@/types/ui";
import { useFeedSelection } from "./useFeedSelection";

/** 並び順切替とカルーセル子画像トグルを検証するための基準投稿データ（古い単一画像1件＋新しい2枚カルーセル1件） */
const initialPosts: FeedPostItem[] = [
  {
    id: "p-older",
    media_type: "IMAGE",
    media_url: "https://example.com/1.jpg",
    permalink: "https://instagram.com/p/p-older",
    timestamp: "2026-09-10T10:00:00Z",
    caption: "古い投稿",
    selected: true,
  },
  {
    id: "p-carousel",
    media_type: "CAROUSEL_ALBUM",
    media_url: "https://example.com/c1.jpg",
    permalink: "https://instagram.com/p/p-carousel",
    timestamp: "2026-09-20T10:00:00Z",
    caption: "新しいカルーセル投稿",
    selected: true,
    children: {
      data: [
        { id: "c1", media_type: "IMAGE", media_url: "https://example.com/c1.jpg" },
        { id: "c2", media_type: "IMAGE", media_url: "https://example.com/c2.jpg" },
      ],
    },
  },
];

describe("投稿選択状態フックの振る舞い (useFeedSelection)", () => {
  it("sortOrder に応じて sortedFeed と selectedPosts の順序が同期すること", async () => {
    const { result, rerender, act } = await renderHook(
      (props?: { sortOrder: EpubSortOrder }) =>
        useFeedSelection({ sortOrder: props?.sortOrder ?? "asc" }),
      { initialProps: { sortOrder: "asc" as EpubSortOrder } },
    );

    await act(() => {
      result.current.setFeed(initialPosts);
    });
    expect(result.current.sortedFeed.map((post) => post.id)).toEqual(["p-older", "p-carousel"]);
    expect(result.current.selectedPosts.map((post) => post.id)).toEqual(["p-older", "p-carousel"]);

    await rerender({ sortOrder: "desc" });
    expect(result.current.sortedFeed.map((post) => post.id)).toEqual(["p-carousel", "p-older"]);
    expect(result.current.selectedPosts.map((post) => post.id)).toEqual(["p-carousel", "p-older"]);
  });

  it("カルーセル子画像をすべて解除すると親が除外され、親再選択で全画像選択へ復帰すること", async () => {
    const { result, act } = await renderHook(() => useFeedSelection({ sortOrder: "asc" }));

    await act(() => {
      result.current.setFeed(initialPosts);
    });
    await act(() => {
      result.current.toggleChildSelect("p-carousel", "c1");
    });
    expect(
      result.current.sortedFeed.find((post) => post.id === "p-carousel")?.selectedChildIds,
    ).toEqual(["c2"]);

    await act(() => {
      result.current.toggleChildSelect("p-carousel", "c2");
    });
    expect(result.current.selectedPosts.map((post) => post.id)).toEqual(["p-older"]);
    expect(
      result.current.sortedFeed.find((post) => post.id === "p-carousel")?.selectedChildIds,
    ).toEqual([]);

    await act(() => {
      result.current.toggleSelect("p-carousel");
    });
    expect(result.current.selectedPosts.map((post) => post.id)).toEqual(["p-older", "p-carousel"]);
    expect(
      result.current.sortedFeed.find((post) => post.id === "p-carousel")?.selectedChildIds,
    ).toBeUndefined();
  });

  it("単体トグル・全解除・全選択・clearFeed で投稿一覧と選択状態が正しく更新されること", async () => {
    const { result, act } = await renderHook(() => useFeedSelection({ sortOrder: "asc" }));

    await act(() => {
      result.current.setFeed(initialPosts);
    });
    await act(() => {
      result.current.toggleSelect("p-older");
    });
    expect(result.current.selectedPosts.map((post) => post.id)).toEqual(["p-carousel"]);

    await act(() => {
      result.current.deselectAll();
    });
    expect(result.current.selectedPosts).toEqual([]);

    await act(() => {
      result.current.selectAll();
    });
    expect(result.current.selectedPosts.map((post) => post.id)).toEqual(["p-older", "p-carousel"]);

    await act(() => {
      result.current.clearFeed();
    });
    expect(result.current.sortedFeed).toEqual([]);
    expect(result.current.selectedPosts).toEqual([]);
  });
});
