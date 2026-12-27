import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import type { FeedPostItem } from "@/types/ui";
import { mswWorker } from "../../../../test-fakes/msw/browser";
import { useFeedFilter } from "./useFeedFilter";

describe("フィード絞り込み・取得フック (useFeedFilter)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("ログイン済み時にハッシュタグ候補を自動取得して公開すること", async () => {
    mswWorker.use(
      http.get("/api/instagram/hashtags", () =>
        HttpResponse.json({
          hashtags: [{ tag: "京都カフェ", count: 5, lastUsedAt: "2026-09-20T09:00:00.000Z" }],
          scannedPosts: 10,
        }),
      ),
    );

    const { result } = await renderHook(() =>
      useFeedFilter({
        isLoggedIn: true,
        isDemoMode: false,
        canUseApp: true,
        sortOrder: "asc",
        onError: vi.fn(),
        onFeedFetched: vi.fn(),
      }),
    );

    await vi.waitFor(() => {
      expect(result.current.isLoadingHashtags).toBe(false);
    });
    expect(result.current.hashtagSuggestions.map((s) => s.tag)).toEqual(["京都カフェ"]);
  });

  it("ハッシュタグ候補取得 API が失敗してもエラー通知せず空配列へフォールバックし、テスト環境では警告ログを抑止すること", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const onError = vi.fn();
    mswWorker.use(
      http.get("/api/instagram/hashtags", () =>
        HttpResponse.json({ error: "API error" }, { status: 500 }),
      ),
    );

    const { result } = await renderHook(() =>
      useFeedFilter({
        isLoggedIn: true,
        isDemoMode: false,
        canUseApp: true,
        sortOrder: "asc",
        onError,
        onFeedFetched: vi.fn(),
      }),
    );

    await vi.waitFor(() => {
      expect(result.current.isLoadingHashtags).toBe(false);
    });
    expect(result.current.hashtagSuggestions).toEqual([]);
    expect(onError).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("未ログイン状態で取得実行するとエラー通知のみ行い API を呼ばないこと", async () => {
    const onError = vi.fn();
    const requestSpy = vi.fn();
    mswWorker.use(
      http.get("/api/instagram/*", () => {
        requestSpy();
        return HttpResponse.json({ items: [] });
      }),
    );

    const { result, act } = await renderHook(() =>
      useFeedFilter({
        isLoggedIn: false,
        isDemoMode: false,
        canUseApp: false,
        sortOrder: "asc",
        onError,
        onFeedFetched: vi.fn(),
      }),
    );

    await act(async () => {
      await result.current.handleFetch();
    });

    expect(onError).toHaveBeenCalledWith("先にログインしてください");
    expect(requestSpy).not.toHaveBeenCalled();
  });

  it("開始日が終了日より後の状態で取得実行するとエラー通知のみ行いフィード取得 API を呼ばないこと", async () => {
    const onError = vi.fn();
    const mediaRequestSpy = vi.fn();
    mswWorker.use(
      http.get("/api/instagram/hashtags", () =>
        HttpResponse.json({ hashtags: [], scannedPosts: 0 }),
      ),
      http.get("/api/instagram/media", () => {
        mediaRequestSpy();
        return HttpResponse.json({ items: [] });
      }),
    );

    const { result, act } = await renderHook(() =>
      useFeedFilter({
        isLoggedIn: true,
        isDemoMode: false,
        canUseApp: true,
        sortOrder: "asc",
        onError,
        onFeedFetched: vi.fn(),
      }),
    );

    await vi.waitFor(() => {
      expect(result.current.isLoadingHashtags).toBe(false);
    });

    await act(() => {
      result.current.setFilter((prev) => ({
        ...prev,
        startDate: "2026-10-21",
        endDate: "2026-10-20",
      }));
    });
    await act(async () => {
      await result.current.handleFetch();
    });

    expect(onError).toHaveBeenCalledWith("開始日は終了日以前の日付を指定してください");
    expect(mediaRequestSpy).not.toHaveBeenCalled();
  });

  it("投稿を 1 件以上取得すると全件選択状態で通知し、自動折りたたみと成功コールバックを実行すること", async () => {
    const onFeedFetched = vi.fn<(items: FeedPostItem[]) => void>();
    const onFetchSuccess = vi.fn();
    mswWorker.use(
      http.get("/api/instagram/hashtags", () =>
        HttpResponse.json({ hashtags: [], scannedPosts: 0 }),
      ),
      http.get("/api/instagram/media", () =>
        HttpResponse.json({
          items: [
            {
              id: "post-1",
              media_type: "IMAGE",
              permalink: "https://www.instagram.com/p/post1/",
              timestamp: "2026-09-18T10:00:00.000Z",
            },
          ],
        }),
      ),
    );

    const { result, act } = await renderHook(() =>
      useFeedFilter({
        isLoggedIn: true,
        isDemoMode: false,
        canUseApp: true,
        sortOrder: "asc",
        onError: vi.fn(),
        onFeedFetched,
        onFetchSuccess,
      }),
    );

    await vi.waitFor(() => {
      expect(result.current.isLoadingHashtags).toBe(false);
    });

    await act(async () => {
      await result.current.handleFetch();
    });

    expect(result.current.isFilterCollapsed).toBe(true);
    expect(result.current.hasFetched).toBe(true);
    expect(onFeedFetched).toHaveBeenCalledWith([
      expect.objectContaining({ id: "post-1", selected: true }),
    ]);
    expect(onFetchSuccess).toHaveBeenCalledTimes(1);
  });

  it("取得結果が 0 件のときは折りたたまず、該当なしエラーを通知すること", async () => {
    const onError = vi.fn();
    const onFetchSuccess = vi.fn();
    mswWorker.use(
      http.get("/api/instagram/hashtags", () =>
        HttpResponse.json({ hashtags: [], scannedPosts: 0 }),
      ),
      http.get("/api/instagram/media", () => HttpResponse.json({ items: [] })),
    );

    const { result, act } = await renderHook(() =>
      useFeedFilter({
        isLoggedIn: true,
        isDemoMode: false,
        canUseApp: true,
        sortOrder: "asc",
        onError,
        onFeedFetched: vi.fn(),
        onFetchSuccess,
      }),
    );

    await vi.waitFor(() => {
      expect(result.current.isLoadingHashtags).toBe(false);
    });

    await act(async () => {
      await result.current.handleFetch();
    });

    expect(result.current.isFilterCollapsed).toBe(false);
    expect(result.current.hasFetched).toBe(true);
    expect(onError).toHaveBeenLastCalledWith(
      "フィードが取得できませんでした。指定した条件に該当する投稿がないか、アカウントに投稿がありません。",
    );
    expect(onFetchSuccess).not.toHaveBeenCalled();
  });

  it("デモ条件適用とリセットでフィルター状態とサンプルハッシュタグ候補が切り替わること", async () => {
    const { result, act } = await renderHook(() =>
      useFeedFilter({
        isLoggedIn: false,
        isDemoMode: true,
        canUseApp: true,
        sortOrder: "asc",
        onError: vi.fn(),
        onFeedFetched: vi.fn(),
      }),
    );

    expect(result.current.hashtagSuggestions.map((s) => s.tag)).toContain("100日チャレンジ");

    await act(() => {
      result.current.applyDemoFilter();
    });
    expect(result.current.filter.hashtag).toBe("100日チャレンジ");
    expect(result.current.fetchFilter.hashtag).toBe("100日チャレンジ");
    expect(result.current.fetchFilter.sortOrder).toBe("asc");
    expect(result.current.hasFetched).toBe(true);

    await act(() => {
      result.current.resetFilter();
    });
    expect(result.current.filter.hashtag).toBe("");
    expect(result.current.fetchFilter.hashtag).toBeUndefined();
    expect(result.current.hasFetched).toBe(false);
  });
});
