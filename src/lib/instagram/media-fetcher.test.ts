/**
 * @file Instagram ドメインの CDN メディア取得境界モジュールの単体テスト。
 */
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { mswServer } from "../../../test-fakes/msw/server";
import {
  fetchMediaBinaries,
  fetchMediaBinary,
  INSTAGRAM_MEDIA_FETCH_CONCURRENCY,
} from "./media-fetcher";

/**
 * テスト用の非同期遅延ヘルパー。
 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

describe("Instagram CDN メディア取得 (fetchMediaBinary / fetchMediaBinaries)", () => {
  it.each([
    {
      label: "動画投稿 (VIDEO) の thumbnail_url",
      item: {
        id: "v1",
        media_type: "VIDEO" as const,
        media_url: "http://example.com/video.mp4",
        thumbnail_url: "http://example.com/video-thumb.jpg",
        permalink: "p",
        timestamp: "t",
      },
      expectedFetchUrl: "http://example.com/video-thumb.jpg",
    },
    {
      label: "カルーセル投稿 (CAROUSEL_ALBUM) の先頭画像",
      item: {
        id: "c1",
        media_type: "CAROUSEL_ALBUM" as const,
        permalink: "p",
        timestamp: "t",
        children: {
          data: [
            { id: "ch1", media_type: "IMAGE" as const, media_url: "http://example.com/ch1.jpg" },
            { id: "ch2", media_type: "IMAGE" as const, media_url: "http://example.com/ch2.jpg" },
          ],
        },
      },
      expectedFetchUrl: "http://example.com/ch1.jpg",
    },
  ])("$label を解決してバイナリ取得すること", async ({ item, expectedFetchUrl }) => {
    const expectedBytes = Buffer.from("img");
    const requestedUrls: string[] = [];
    mswServer.use(
      http.get("http://example.com/*", ({ request }) => {
        requestedUrls.push(request.url);
        return HttpResponse.arrayBuffer(
          expectedBytes.buffer.slice(
            expectedBytes.byteOffset,
            expectedBytes.byteOffset + expectedBytes.byteLength,
          ),
          { status: 200, headers: { "Content-Type": "image/jpeg" } },
        );
      }),
    );

    const result = await fetchMediaBinary(item);

    expect(requestedUrls).toEqual([expectedFetchUrl]);
    expect(result).toEqual(expectedBytes);
  });

  it("解決できる画像 URL が存在しない場合にエラーを送出する", async () => {
    await expect(
      fetchMediaBinary({
        id: "empty-1",
        media_type: "VIDEO",
        permalink: "p",
        timestamp: "t",
      }),
    ).rejects.toThrow("画像のURLが見つかりません: empty-1");
  });

  it("画像の取得に失敗した場合にエラーを送出する", async () => {
    mswServer.use(
      http.get("http://example.com/x.jpg", () => HttpResponse.text("error", { status: 500 })),
    );

    await expect(
      fetchMediaBinary({
        id: "1",
        media_url: "http://example.com/x.jpg",
        permalink: "p",
        timestamp: "t",
      }),
    ).rejects.toThrow("画像の取得に失敗しました: 500");
  });

  it("複数投稿のバイナリ取得を同時実行数上限内で並列実行する", async () => {
    const items = Array.from({ length: 12 }, (_, index) => ({
      id: `post-${index + 1}`,
      media_url: `https://cdn.example.com/post-${index + 1}.jpg`,
      permalink: `https://instagram.com/p/${index + 1}`,
      timestamp: new Date(Date.UTC(2026, 8, index + 1)).toISOString(),
    }));

    let inFlight = 0;
    let maxInFlight = 0;
    let totalCalls = 0;
    mswServer.use(
      http.get("https://cdn.example.com/*", async () => {
        totalCalls += 1;
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await delay(15);
        inFlight -= 1;
        const bytes = Buffer.from("img");
        return HttpResponse.arrayBuffer(
          bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
          { status: 200, headers: { "Content-Type": "image/jpeg" } },
        );
      }),
    );

    const binaries = await fetchMediaBinaries(items);

    expect(INSTAGRAM_MEDIA_FETCH_CONCURRENCY).toBe(5);
    expect(maxInFlight).toBe(INSTAGRAM_MEDIA_FETCH_CONCURRENCY);
    expect(binaries).toHaveLength(12);
    expect(totalCalls).toBe(12);
  });

  it("並列取得の完了順が前後しても入力順でバイナリを返す", async () => {
    const items = ["first", "second", "third"].map((id) => ({
      id,
      media_url: `https://cdn.example.com/${id}.jpg`,
      permalink: `https://instagram.com/p/${id}`,
      timestamp: "2026-09-01T00:00:00.000Z",
    }));
    mswServer.use(
      http.get("https://cdn.example.com/*", async ({ request }) => {
        const id = request.url.split("/").pop()?.replace(".jpg", "") ?? "";
        await delay(id === "first" ? 30 : 5);
        const bytes = Buffer.from(id);
        return HttpResponse.arrayBuffer(
          bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
          { status: 200, headers: { "Content-Type": "image/jpeg" } },
        );
      }),
    );

    const binaries = await fetchMediaBinaries(items);

    expect(binaries).toEqual(items.map((item) => Buffer.from(item.id)));
  });
});
