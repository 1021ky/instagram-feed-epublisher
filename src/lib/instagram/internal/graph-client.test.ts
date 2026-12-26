/**
 * @file Unit tests for Instagram `/me/media` client (`graph-client.ts`).
 */
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { mswServer } from "../../../../test-fakes/msw/server";
import {
  calculateMaxLookbackMs,
  DEFAULT_MAX_SCAN_ITEMS,
  DEFAULT_PAGE_LIMIT,
  fetchGraphMedia,
  MAX_LOOKBACK_YEARS,
} from "./graph-client";
import type { InstagramMedia } from "../types";

function createMediaItems(
  count: number,
  options?: {
    prefix?: string;
    baseTimestampMs?: number;
    stepMs?: number;
    caption?: string;
  },
): InstagramMedia[] {
  const prefix = options?.prefix ?? "post";
  const baseMs = options?.baseTimestampMs ?? Date.parse("2026-10-15T12:00:00Z");
  const stepMs = options?.stepMs ?? 3_600_000;
  const caption = options?.caption ?? "#challenge post";

  return Array.from({ length: count }, (_, idx) => ({
    id: `${prefix}-${idx + 1}`,
    caption,
    media_url: `https://example.com/${prefix}-${idx + 1}.jpg`,
    permalink: `https://instagram.com/p/${prefix}-${idx + 1}`,
    timestamp: new Date(baseMs - idx * stepMs).toISOString(),
  }));
}

describe("投稿一覧ページネーション・絞り込み取得クライアント (fetchGraphMedia)", () => {
  it("トークン未指定時にエラーを送出する", async () => {
    await expect(fetchGraphMedia("")).rejects.toThrow("アクセストークンがありません");
  });

  it("リクエスト URL に limit=100 および期間指定時の since / until が付与される", async () => {
    const calledUrls: string[] = [];
    mswServer.use(
      http.get("https://graph.instagram.com/me/media", ({ request }) => {
        calledUrls.push(request.url);
        return HttpResponse.json({ data: createMediaItems(1) });
      }),
    );

    await fetchGraphMedia("token", {
      filter: {
        startDate: "2026-09-01",
        endDate: "2026-10-01",
        maxCount: 200,
      },
    });

    expect(calledUrls).toHaveLength(1);
    const calledUrl = new URL(calledUrls[0]);
    expect(calledUrl.searchParams.get("limit")).toBe(String(DEFAULT_PAGE_LIMIT));
    expect(calledUrl.searchParams.get("since")).toBe(
      String(Math.floor(Date.parse("2026-09-01T00:00:00Z") / 1000)),
    );
    expect(calledUrl.searchParams.get("until")).toBe(
      String(Math.floor(Date.parse("2026-10-01T23:59:59Z") / 1000)),
    );
  });

  it("【複数ページ取得】24件で止まらず、paging.next / cursors.after を辿って 100件×2ページ = 200件すべて取得できる", async () => {
    const page1 = createMediaItems(100, {
      prefix: "p1",
      baseTimestampMs: Date.parse("2026-10-15T00:00:00Z"),
    });
    const page2 = createMediaItems(100, {
      prefix: "p2",
      baseTimestampMs: Date.parse("2026-10-05T00:00:00Z"),
    });

    const calledUrls: string[] = [];
    mswServer.use(
      http.get("https://graph.instagram.com/me/media", ({ request }) => {
        calledUrls.push(request.url);
        if (calledUrls.length === 1) {
          return HttpResponse.json({
            data: page1,
            paging: {
              cursors: { after: "cursor-page-2" },
              next: "https://graph.instagram.com/me/media?after=cursor-page-2",
            },
          });
        }
        return HttpResponse.json({ data: page2 });
      }),
    );

    const items = await fetchGraphMedia("token", {
      filter: {
        startDate: "2026-09-01",
        endDate: "2026-10-20",
        maxCount: 200,
      },
    });

    expect(items).toHaveLength(200);
    expect(calledUrls).toHaveLength(2);
    const secondCallUrl = new URL(calledUrls[1]);
    expect(secondCallUrl.searchParams.get("after")).toBe("cursor-page-2");
  });

  it("【maxCount到達停止】フィルタ合致件数が maxCount に達した時点で次ページ取得を停止する", async () => {
    const page1 = createMediaItems(100, { prefix: "p1" });
    const page2 = createMediaItems(100, { prefix: "p2" });

    let callCount = 0;
    mswServer.use(
      http.get("https://graph.instagram.com/me/media", () => {
        callCount += 1;
        if (callCount === 1) {
          return HttpResponse.json({
            data: page1,
            paging: {
              cursors: { after: "cursor-2" },
              next: "https://graph.instagram.com/me/media?after=cursor-2",
            },
          });
        }
        return HttpResponse.json({
          data: page2,
          paging: {
            cursors: { after: "cursor-3" },
            next: "https://graph.instagram.com/me/media?after=cursor-3",
          },
        });
      }),
    );

    const items = await fetchGraphMedia("token", {
      filter: {
        startDate: "2026-01-01",
        endDate: "2026-10-20",
        maxCount: 150,
      },
    });

    // 2ページ目（計200件）で maxCount=150 を満たすため、3ページ目はリクエストしない
    expect(callCount).toBe(2);
    expect(items).toHaveLength(200);
  });

  it("【最大スキャン500件上限】合致件数が maxCount 未満でも累積スキャン500件（5ページ）で打ち切る", async () => {
    let callCount = 0;
    mswServer.use(
      http.get("https://graph.instagram.com/me/media", ({ request }) => {
        callCount += 1;
        const url = new URL(request.url);
        const after = url.searchParams.get("after") ?? "0";
        const pageNum = Number(after) + 1;
        return HttpResponse.json({
          data: createMediaItems(100, {
            prefix: `p${pageNum}`,
            caption: "#other_tag",
          }),
          paging: {
            cursors: { after: String(pageNum) },
            next: `https://graph.instagram.com/me/media?after=${pageNum}`,
          },
        });
      }),
    );

    const items = await fetchGraphMedia("token", {
      filter: {
        hashtag: "target_tag",
        startDate: "2025-01-01",
        endDate: "2026-10-20",
        maxCount: 200,
      },
    });

    // 100件 × 5ページ = 500件 (DEFAULT_MAX_SCAN_ITEMS) で確実に停止すること
    expect(callCount).toBe(5);
    expect(items).toHaveLength(DEFAULT_MAX_SCAN_ITEMS);
  });

  it("【期間指定あり・Early Exit】startDate より古い投稿に到達した時点でそれ以前を除外し次ページ取得を打ち切る", async () => {
    const inRangeItems = createMediaItems(30, {
      prefix: "in-range",
      baseTimestampMs: Date.parse("2026-10-10T00:00:00Z"),
    });
    const olderItems = createMediaItems(10, {
      prefix: "out-of-range",
      baseTimestampMs: Date.parse("2026-08-15T00:00:00Z"),
    });

    let callCount = 0;
    mswServer.use(
      http.get("https://graph.instagram.com/me/media", () => {
        callCount += 1;
        return HttpResponse.json({
          data: [...inRangeItems, ...olderItems],
          paging: {
            cursors: { after: "cursor-next" },
            next: "https://graph.instagram.com/me/media?after=cursor-next",
          },
        });
      }),
    );

    const items = await fetchGraphMedia("token", {
      filter: {
        startDate: "2026-09-01",
        endDate: "2026-10-20",
        maxCount: 200,
      },
    });

    expect(callCount).toBe(1);
    expect(items).toHaveLength(30);
  });

  it("【期間指定なし・最大2年制限】期間未指定時は現在から2年前が since に設定され、2年より古い投稿に到達した時点で打ち切る", async () => {
    const baseNow = new Date("2026-10-20T00:00:00Z");
    const twoYearsAgoMs = calculateMaxLookbackMs(baseNow, MAX_LOOKBACK_YEARS);

    const withinTwoYears = createMediaItems(40, {
      prefix: "recent",
      baseTimestampMs: Date.parse("2025-05-01T00:00:00Z"),
    });
    const olderThanTwoYears = createMediaItems(10, {
      prefix: "ancient",
      baseTimestampMs: Date.parse("2024-01-15T00:00:00Z"), // 2年超前
    });

    const calledUrls: string[] = [];
    mswServer.use(
      http.get("https://graph.instagram.com/me/media", ({ request }) => {
        calledUrls.push(request.url);
        return HttpResponse.json({
          data: [...withinTwoYears, ...olderThanTwoYears],
          paging: {
            cursors: { after: "cursor-more" },
            next: "https://graph.instagram.com/me/media?after=cursor-more",
          },
        });
      }),
    );

    const items = await fetchGraphMedia("token", {
      now: baseNow,
      filter: {
        maxCount: 200,
      },
    });

    expect(calledUrls).toHaveLength(1);
    const calledUrl = new URL(calledUrls[0]);
    expect(calledUrl.searchParams.get("since")).toBe(String(Math.floor(twoYearsAgoMs / 1000)));
    expect(calledUrl.searchParams.get("until")).toBeNull();
    // 2年以内の40件のみが含まれ、2年超前の10件は除外＆次ページ取得を打ち切る
    expect(items).toHaveLength(40);
  });

  it("【異常系・冪等性】同一カーソルによる無限ループ防止と重複 id の排除が機能する", async () => {
    const duplicateItems = [
      {
        id: "dup-1",
        caption: "hello",
        media_url: "https://example.com/1.jpg",
        permalink: "https://instagram.com/p/1",
        timestamp: "2026-10-10T00:00:00Z",
      },
      {
        id: "dup-1",
        caption: "hello",
        media_url: "https://example.com/1.jpg",
        permalink: "https://instagram.com/p/1",
        timestamp: "2026-10-10T00:00:00Z",
      },
    ];

    let callCount = 0;
    mswServer.use(
      http.get("https://graph.instagram.com/me/media", () => {
        callCount += 1;
        return HttpResponse.json({
          data: duplicateItems,
          paging: {
            cursors: { after: "same-cursor" },
            next: "https://graph.instagram.com/me/media?after=same-cursor",
          },
        });
      }),
    );

    const items = await fetchGraphMedia("token", {
      filter: {
        startDate: "2026-10-01",
        endDate: "2026-10-20",
        maxCount: 200,
      },
    });

    expect(callCount).toBe(2);
    expect(items).toHaveLength(1);
    expect(items[0]?.id).toBe("dup-1");
  });

  it("【途中ページリトライ】2ページ目取得時に一時エラーが発生しても、2ページ目のみリトライして完走する", async () => {
    const page1 = createMediaItems(100, { prefix: "p1" });
    const page2 = createMediaItems(50, { prefix: "p2" });

    let callCount = 0;
    mswServer.use(
      http.get("https://graph.instagram.com/me/media", () => {
        callCount += 1;
        if (callCount === 1) {
          return HttpResponse.json({
            data: page1,
            paging: {
              cursors: { after: "cursor-p2" },
              next: "https://graph.instagram.com/me/media?after=cursor-p2",
            },
          });
        }
        if (callCount === 2) {
          return HttpResponse.text("Service Unavailable", { status: 503 });
        }
        return HttpResponse.json({ data: page2 });
      }),
    );

    const items = await fetchGraphMedia("token", {
      filter: {
        startDate: "2026-09-01",
        endDate: "2026-10-20",
        maxCount: 200,
      },
      minRetryDelayMs: 1,
      maxRetryDelayMs: 5,
    });

    expect(callCount).toBe(3);
    expect(items).toHaveLength(150);
  });

  it("【fields オプション指定】指定された fields パラメータが Meta Graph API リクエストに反映されること", async () => {
    const calledUrls: string[] = [];
    mswServer.use(
      http.get("https://graph.instagram.com/me/media", ({ request }) => {
        calledUrls.push(request.url);
        return HttpResponse.json({ data: createMediaItems(1) });
      }),
    );

    await fetchGraphMedia("token", {
      fields: "id,caption,timestamp",
      maxScanItems: 10,
    });

    expect(calledUrls).toHaveLength(1);
    const calledUrl = new URL(calledUrls[0]);
    expect(calledUrl.searchParams.get("fields")).toBe("id,caption,timestamp");
  });

  it("【デフォルト fields】media_type・thumbnail_url・children を含むフィールドを要求すること", async () => {
    const calledUrls: string[] = [];
    mswServer.use(
      http.get("https://graph.instagram.com/me/media", ({ request }) => {
        calledUrls.push(request.url);
        return HttpResponse.json({ data: createMediaItems(1) });
      }),
    );

    await fetchGraphMedia("token", { maxScanItems: 10 });

    const calledUrl = new URL(calledUrls[0]);
    const fields = calledUrl.searchParams.get("fields") ?? "";
    expect(fields).toContain("media_type");
    expect(fields).toContain("thumbnail_url");
    expect(fields).toContain("children{id,media_type,media_url,thumbnail_url}");
  });
});
