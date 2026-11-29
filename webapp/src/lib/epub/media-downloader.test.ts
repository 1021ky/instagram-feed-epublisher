/**
 * @file 投稿メディア画像ダウンローダーの単体テスト
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadMedia } from "./media-downloader";

/** 元の fetch 実装をテスト後に復元するための退避参照 */
const originalFetch = globalThis.fetch;

/** デモモードと同等の角丸・viewBox 付き SVG 画像文字列（透過コーナー白背景補完の検証用） */
const demoStyleSvg = `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1080">
    <rect width="1080" height="1080" rx="96" fill="#3b82f6" />
  </svg>
`;

vi.mock("node:fs/promises", async () => {
  const actual = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
  return {
    ...actual,
    writeFile: vi.fn(),
  };
});

/**
 * 指定サイズのテスト用 PNG バッファを生成する。
 */
async function createTestPngBuffer(
  width: number,
  height: number,
  options?: { alpha?: number },
): Promise<Buffer> {
  return await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 80, g: 140, b: 220, alpha: options?.alpha ?? 1 },
    },
  })
    .png()
    .toBuffer();
}

/**
 * Buffer から fetch の成功レスポンスモックを生成する。
 */
function createImageResponse(buffer: Buffer): Response {
  const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
  return {
    ok: true,
    arrayBuffer: async () => arrayBuffer,
  } as Response;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(writeFile).mockResolvedValue(undefined);
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("メディア画像のダウンロード保存と最適化 (downloadMedia)", () => {
  it.each([
    {
      label: "長辺上限を超過する横長画像 (2400x1200 -> 1200x600)",
      inputWidth: 2400,
      inputHeight: 1200,
      alpha: 1,
      expectedWidth: 1200,
      expectedHeight: 600,
    },
    {
      label: "長辺上限を超過する縦長画像 (1600x2400 -> 800x1200)",
      inputWidth: 1600,
      inputHeight: 2400,
      alpha: 1,
      expectedWidth: 800,
      expectedHeight: 1200,
    },
    {
      label: "長辺上限ちょうどの正方形画像 (1200x1200 -> 1200x1200)",
      inputWidth: 1200,
      inputHeight: 1200,
      alpha: 1,
      expectedWidth: 1200,
      expectedHeight: 1200,
    },
    {
      label: "長辺上限未満の小さい画像 (400x300 -> 拡大せず 400x300)",
      inputWidth: 400,
      inputHeight: 300,
      alpha: 1,
      expectedWidth: 400,
      expectedHeight: 300,
    },
    {
      label: "透過チャンネル付き PNG 画像 (800x600 -> 800x600 JPEG)",
      inputWidth: 800,
      inputHeight: 600,
      alpha: 0.5,
      expectedWidth: 800,
      expectedHeight: 600,
    },
  ])(
    "$label を JPEG 最適化して保存し確定サイズを返すこと",
    async ({ inputWidth, inputHeight, alpha, expectedWidth, expectedHeight }) => {
      const pngBuffer = await createTestPngBuffer(inputWidth, inputHeight, { alpha });
      globalThis.fetch = vi.fn().mockResolvedValue(createImageResponse(pngBuffer));

      const result = await downloadMedia(
        { id: "1", media_url: "http://example.com/x.png", permalink: "p", timestamp: "t" },
        "/tmp",
      );

      expect(result).toEqual({
        filePath: "/tmp/1.jpg",
        width: expectedWidth,
        height: expectedHeight,
      });

      const writtenBuffer = vi.mocked(writeFile).mock.calls[0]?.[1] as Buffer;
      const meta = await sharp(writtenBuffer).metadata();
      expect(meta.format).toBe("jpeg");
      expect(meta.width).toBe(expectedWidth);
      expect(meta.height).toBe(expectedHeight);
      expect(meta.hasAlpha).toBe(false);
    },
  );

  it("EXIF の回転情報をピクセルへ反映しつつ EXIF メタデータを削除すること", async () => {
    const jpegWithExif = await sharp({
      create: {
        width: 400,
        height: 200,
        channels: 3,
        background: { r: 200, g: 100, b: 50 },
      },
    })
      .jpeg()
      .withMetadata({
        orientation: 6,
        exif: {
          IFD0: { Make: "TestCamera" },
        },
      })
      .toBuffer();

    globalThis.fetch = vi.fn().mockResolvedValue(createImageResponse(jpegWithExif));

    const result = await downloadMedia(
      { id: "exif-1", media_url: "http://example.com/exif.jpg", permalink: "p", timestamp: "t" },
      "/tmp",
    );

    expect(result).toEqual({
      filePath: "/tmp/exif-1.jpg",
      width: 200,
      height: 400,
    });

    const writtenBuffer = vi.mocked(writeFile).mock.calls[0]?.[1] as Buffer;
    const meta = await sharp(writtenBuffer).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.width).toBe(200);
    expect(meta.height).toBe(400);
    expect(meta.exif).toBeUndefined();
  });

  it("デモ用 SVG の透過背景を白背景でフラット化した JPEG として保存すること", async () => {
    const svgBuffer = Buffer.from(demoStyleSvg, "utf-8");
    globalThis.fetch = vi.fn().mockResolvedValue(createImageResponse(svgBuffer));

    const result = await downloadMedia(
      {
        id: "demo-1",
        media_url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(demoStyleSvg)}`,
        permalink: "p",
        timestamp: "t",
      },
      "/tmp",
    );

    expect(result.filePath).toBe("/tmp/demo-1.jpg");
    expect(result.width).toBeGreaterThan(0);
    expect(result.height).toBeGreaterThan(0);
    expect(result.width).toBeLessThanOrEqual(1200);
    expect(result.height).toBeLessThanOrEqual(1200);

    const writtenBuffer = vi.mocked(writeFile).mock.calls[0]?.[1] as Buffer;
    const { data, info } = await sharp(writtenBuffer)
      .extract({ left: 0, top: 0, width: 1, height: 1 })
      .raw()
      .toBuffer({ resolveWithObject: true });

    expect(info.channels).toBe(3);
    // 左上の角丸外側は白背景 (#ffffff) に近い色になっていること
    expect(data[0]).toBeGreaterThan(240);
    expect(data[1]).toBeGreaterThan(240);
    expect(data[2]).toBeGreaterThan(240);
  });

  it("大容量の PNG フィクスチャ画像を大幅に軽量化して JPEG 保存すること", async () => {
    const fixturePath = path.resolve(
      process.cwd(),
      "src/__fixtures__/images/feed_img_sample02.png",
    );
    const originalBuffer = await readFile(fixturePath);
    globalThis.fetch = vi.fn().mockResolvedValue(createImageResponse(originalBuffer));

    const result = await downloadMedia(
      {
        id: "fixture-2",
        media_url: "http://example.com/sample02.png",
        permalink: "p",
        timestamp: "t",
      },
      "/tmp",
    );

    const writtenBuffer = vi.mocked(writeFile).mock.calls[0]?.[1] as Buffer;
    expect(result.filePath).toBe("/tmp/fixture-2.jpg");
    expect(result.width).toBe(1176);
    expect(result.height).toBe(1183);
    expect(writtenBuffer.length).toBeLessThan(originalBuffer.length * 0.4);
  });

  it("sharp での変換に失敗した場合は元画像バッファをそのまま保存しサイズ未指定で返すこと", async () => {
    const invalidBytes = Buffer.from("not-a-valid-image-buffer");
    globalThis.fetch = vi.fn().mockResolvedValue(createImageResponse(invalidBytes));

    const result = await downloadMedia(
      {
        id: "broken-1",
        media_url: "http://example.com/broken.jpg",
        permalink: "p",
        timestamp: "t",
      },
      "/tmp",
    );

    expect(result).toEqual({ filePath: "/tmp/broken-1.jpg" });
    expect(writeFile).toHaveBeenCalledWith("/tmp/broken-1.jpg", invalidBytes);
  });

  it("画像の取得に失敗した場合にエラーを送出する", async () => {
    const response = { ok: false, status: 500 } as Response;
    globalThis.fetch = vi.fn().mockResolvedValue(response);

    await expect(
      downloadMedia(
        { id: "1", media_url: "http://example.com/x.jpg", permalink: "p", timestamp: "t" },
        "/tmp",
      ),
    ).rejects.toThrow("画像の取得に失敗しました");
  });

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
      expectedPath: "/tmp/v1.jpg",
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
      expectedPath: "/tmp/c1.jpg",
    },
  ])("$label を解決してダウンロードすること", async ({ item, expectedFetchUrl, expectedPath }) => {
    const pngBuffer = await createTestPngBuffer(320, 240);
    const fetchMock = vi.fn().mockResolvedValue(createImageResponse(pngBuffer));
    globalThis.fetch = fetchMock;

    const result = await downloadMedia(item, "/tmp");
    expect(fetchMock).toHaveBeenCalledWith(expectedFetchUrl);
    expect(result).toEqual({
      filePath: expectedPath,
      width: 320,
      height: 240,
    });
  });

  it("解決できる画像 URL が存在しない場合にエラーを送出する", async () => {
    await expect(
      downloadMedia(
        {
          id: "empty-1",
          media_type: "VIDEO",
          permalink: "p",
          timestamp: "t",
        },
        "/tmp",
      ),
    ).rejects.toThrow("画像のURLが見つかりません: empty-1");
  });
});
