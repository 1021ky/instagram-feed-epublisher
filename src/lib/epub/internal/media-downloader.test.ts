/**
 * @file EPUB 用メディアバイナリ最適化・保存ユーティリティの単体テスト。
 */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import { MAX_IMAGE_DIMENSION, saveMediaBinary } from "./media-downloader";

/** デモモードと同等の角丸・viewBox 付き SVG 画像文字列（透過コーナー白背景補完の検証用）。 */
const demoStyleSvg = `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1080">
    <rect width="1080" height="1080" rx="96" fill="#3b82f6" />
  </svg>
`;

/** テストごとの一時出力ディレクトリ一覧。 */
const tempDirs: string[] = [];

/**
 * テスト用の一時出力ディレクトリを作成して記録します。
 */
async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "epub-media-save-test-"));
  tempDirs.push(dir);
  return dir;
}

/**
 * 指定サイズのテスト用 PNG バッファを生成します。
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

afterEach(async () => {
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    await rm(dir, { recursive: true, force: true });
  }
});

describe("EPUB 用メディア最適化・保存 (saveMediaBinary)", () => {
  it.each([
    {
      label: "長辺上限を超過する横長画像 (3200x1600 -> 1600x800)",
      inputWidth: 3200,
      inputHeight: 1600,
      alpha: 1,
      expectedWidth: 1600,
      expectedHeight: 800,
    },
    {
      label: "長辺上限を超過する縦長画像 (1600x2400 -> 1067x1600)",
      inputWidth: 1600,
      inputHeight: 2400,
      alpha: 1,
      expectedWidth: 1067,
      expectedHeight: 1600,
    },
    {
      label: "長辺上限ちょうどの正方形画像 (1600x1600 -> 1600x1600)",
      inputWidth: 1600,
      inputHeight: 1600,
      alpha: 1,
      expectedWidth: 1600,
      expectedHeight: 1600,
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
      label: "透過チャンネル付き PNG 画像 (800x600 -> 800x600 sRGB JPEG)",
      inputWidth: 800,
      inputHeight: 600,
      alpha: 0.5,
      expectedWidth: 800,
      expectedHeight: 600,
    },
  ])(
    "$label を sRGB JPEG 最適化して保存し確定サイズを返すこと",
    async ({ inputWidth, inputHeight, alpha, expectedWidth, expectedHeight }) => {
      const outputDir = await createTempDir();
      const pngBuffer = await createTestPngBuffer(inputWidth, inputHeight, { alpha });

      const result = await saveMediaBinary("1", pngBuffer, outputDir);

      expect(result).toEqual({
        filePath: path.join(outputDir, "1.jpg"),
        width: expectedWidth,
        height: expectedHeight,
      });

      const writtenBuffer = await readFile(result.filePath);
      const meta = await sharp(writtenBuffer).metadata();
      expect(meta.format).toBe("jpeg");
      expect(meta.space).toBe("srgb");
      expect(meta.width).toBe(expectedWidth);
      expect(meta.height).toBe(expectedHeight);
      expect(meta.hasAlpha).toBe(false);
    },
  );

  it("EXIF の回転情報をピクセルへ反映しつつ EXIF メタデータを削除すること", async () => {
    const outputDir = await createTempDir();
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
      })
      .withExifMerge({
        IFD0: { Make: "TestCamera" },
      })
      .toBuffer();

    const result = await saveMediaBinary("exif-1", jpegWithExif, outputDir);

    expect(result).toEqual({
      filePath: path.join(outputDir, "exif-1.jpg"),
      width: 200,
      height: 400,
    });

    const writtenBuffer = await readFile(result.filePath);
    const meta = await sharp(writtenBuffer).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.width).toBe(200);
    expect(meta.height).toBe(400);
    expect(meta.exif).toBeUndefined();
  });

  it("デモ用 SVG の透過背景を白背景でフラット化した JPEG として保存すること", async () => {
    const outputDir = await createTempDir();
    const svgBuffer = Buffer.from(demoStyleSvg, "utf-8");

    const result = await saveMediaBinary("demo-1", svgBuffer, outputDir);

    expect(result.filePath).toBe(path.join(outputDir, "demo-1.jpg"));
    expect(result.width).toBeGreaterThan(0);
    expect(result.height).toBeGreaterThan(0);
    expect(result.width).toBeLessThanOrEqual(MAX_IMAGE_DIMENSION);
    expect(result.height).toBeLessThanOrEqual(MAX_IMAGE_DIMENSION);

    const writtenBuffer = await readFile(result.filePath);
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
    const outputDir = await createTempDir();
    const fixturePath = path.resolve(
      process.cwd(),
      "src/__fixtures__/images/feed_img_sample02.png",
    );
    const originalBuffer = await readFile(fixturePath);

    const result = await saveMediaBinary("fixture-2", originalBuffer, outputDir);

    const writtenBuffer = await readFile(result.filePath);
    expect(result.filePath).toBe(path.join(outputDir, "fixture-2.jpg"));
    expect(result.width).toBe(1176);
    expect(result.height).toBe(1183);
    expect(writtenBuffer.length).toBeLessThan(originalBuffer.length * 0.4);
  });

  it("sharp での変換に失敗した場合は元画像バッファをそのまま保存しサイズ未指定で返すこと", async () => {
    const outputDir = await createTempDir();
    const invalidBytes = Buffer.from("not-a-valid-image-buffer");

    const result = await saveMediaBinary("broken-1", invalidBytes, outputDir);

    expect(result).toEqual({ filePath: path.join(outputDir, "broken-1.jpg") });
    await expect(readFile(result.filePath)).resolves.toEqual(invalidBytes);
  });
});
