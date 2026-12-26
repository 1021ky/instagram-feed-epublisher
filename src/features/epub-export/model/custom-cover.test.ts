/**
 * @file カスタム表紙画像モデル（フォーマット・容量・比率・解像度の一括検証と箇条書きエラー生成）の単体テスト。
 */
import { describe, expect, it } from "vitest";
import {
  CUSTOM_COVER_FORMAT_ERROR,
  CUSTOM_COVER_MAX_BYTES,
  CUSTOM_COVER_RATIO_ERROR,
  CUSTOM_COVER_RESOLUTION_ERROR,
  CUSTOM_COVER_SIZE_ERROR,
  detectCoverFormatFromMagicBytes,
  formatCoverErrorBullets,
  resolveCoverFormatFromExtension,
  resolveCoverFormatFromMime,
  validateCoverAttributes,
  validateCustomCoverFile,
} from "./custom-cover";

/** テスト用の JPEG マジックバイト列 */
const JPEG_MAGIC = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
/** テスト用の PNG マジックバイト列 */
const PNG_MAGIC = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** テスト用の WebP マジックバイト列 */
const WEBP_MAGIC = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

describe("カスタム表紙フォーマット判定ヘルパー", () => {
  it.each([
    { label: "拡張子 .jpg", name: "cover.jpg", expected: "jpeg" },
    { label: "拡張子 .JPEG（大文字）", name: "COVER.JPEG", expected: "jpeg" },
    { label: "拡張子 .png", name: "cover.png", expected: "png" },
    { label: "拡張子 .webp", name: "cover.webp", expected: "webp" },
    { label: "非対応拡張子 .gif", name: "cover.gif", expected: null },
    { label: "非対応拡張子 .svg", name: "cover.svg", expected: null },
  ])("$label から $expected を判定すること", ({ name, expected }) => {
    expect(resolveCoverFormatFromExtension(name)).toBe(expected);
  });

  it.each([
    { label: "image/jpeg", mime: "image/jpeg", expected: "jpeg" },
    { label: "image/png", mime: "image/png", expected: "png" },
    { label: "image/webp", mime: "image/webp", expected: "webp" },
    { label: "image/svg+xml", mime: "image/svg+xml", expected: null },
    { label: "application/pdf", mime: "application/pdf", expected: null },
  ])("MIME $label から $expected を判定すること", ({ mime, expected }) => {
    expect(resolveCoverFormatFromMime(mime)).toBe(expected);
  });

  it.each([
    { label: "JPEG", bytes: JPEG_MAGIC, expected: "jpeg" },
    { label: "PNG", bytes: PNG_MAGIC, expected: "png" },
    { label: "WebP", bytes: WEBP_MAGIC, expected: "webp" },
    {
      label: "GIF (GIF89a)",
      bytes: new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]),
      expected: null,
    },
  ])("マジックバイト $label から $expected を判定すること", ({ bytes, expected }) => {
    expect(detectCoverFormatFromMagicBytes(bytes)).toBe(expected);
  });
});

describe("カスタム表紙属性の一括検証 (validateCoverAttributes)", () => {
  it.each([
    {
      label: "推奨 JPEG (1600x2560, 5MBちょうど)",
      input: {
        extensionFormat: "jpeg" as const,
        mimeFormat: "jpeg" as const,
        magicFormat: "jpeg" as const,
        sizeBytes: CUSTOM_COVER_MAX_BYTES,
        dimensions: { width: 1600, height: 2560 },
      },
      expected: [],
    },
    {
      label: "最小解像度 PNG (1400x2240)",
      input: {
        extensionFormat: "png" as const,
        mimeFormat: "png" as const,
        magicFormat: "png" as const,
        sizeBytes: 1024,
        dimensions: { width: 1400, height: 2240 },
      },
      expected: [],
    },
    {
      label: "最大解像度 WebP (3200x5120)",
      input: {
        extensionFormat: "webp" as const,
        mimeFormat: "webp" as const,
        magicFormat: "webp" as const,
        sizeBytes: 1024,
        dimensions: { width: 3200, height: 5120 },
      },
      expected: [],
    },
    {
      label: "拡張子偽装（拡張子JPEG・中身PNG）",
      input: {
        extensionFormat: "jpeg" as const,
        mimeFormat: "jpeg" as const,
        magicFormat: "png" as const,
        sizeBytes: 1024,
        dimensions: { width: 1600, height: 2560 },
      },
      expected: [CUSTOM_COVER_FORMAT_ERROR],
    },
    {
      label: "5MB + 1バイトの容量超過",
      input: {
        extensionFormat: "jpeg" as const,
        mimeFormat: "jpeg" as const,
        magicFormat: "jpeg" as const,
        sizeBytes: CUSTOM_COVER_MAX_BYTES + 1,
        dimensions: { width: 1600, height: 2560 },
      },
      expected: [CUSTOM_COVER_SIZE_ERROR],
    },
    {
      label: "比率1px不一致 (1600x2561)",
      input: {
        extensionFormat: "jpeg" as const,
        mimeFormat: "jpeg" as const,
        magicFormat: "jpeg" as const,
        sizeBytes: 1024,
        dimensions: { width: 1600, height: 2561 },
      },
      expected: [CUSTOM_COVER_RATIO_ERROR],
    },
    {
      label: "正方形 (2000x2000) は比率不一致のみ（幅・高さ境界内でも比率NG）",
      input: {
        extensionFormat: "jpeg" as const,
        mimeFormat: "jpeg" as const,
        magicFormat: "jpeg" as const,
        sizeBytes: 1024,
        dimensions: { width: 2000, height: 2000 },
      },
      expected: [CUSTOM_COVER_RATIO_ERROR, CUSTOM_COVER_RESOLUTION_ERROR],
    },
    {
      label: "複数違反: 比率不一致＋解像度未満＋容量超過",
      input: {
        extensionFormat: "png" as const,
        mimeFormat: "png" as const,
        magicFormat: "png" as const,
        sizeBytes: CUSTOM_COVER_MAX_BYTES + 1,
        dimensions: { width: 1000, height: 1000 },
      },
      expected: [CUSTOM_COVER_SIZE_ERROR, CUSTOM_COVER_RATIO_ERROR, CUSTOM_COVER_RESOLUTION_ERROR],
    },
    {
      label: "複数違反: フォーマット不一致＋容量超過",
      input: {
        extensionFormat: null,
        mimeFormat: null,
        magicFormat: null,
        sizeBytes: CUSTOM_COVER_MAX_BYTES + 100,
        dimensions: null,
      },
      expected: [CUSTOM_COVER_FORMAT_ERROR, CUSTOM_COVER_SIZE_ERROR],
    },
  ])("$label を検証し期待するエラー一覧を返すこと", ({ input, expected }) => {
    expect(validateCoverAttributes(input)).toEqual(expected);
  });

  it("formatCoverErrorBullets が複数エラーを箇条書き文字列へ整形すること", () => {
    expect(formatCoverErrorBullets([CUSTOM_COVER_SIZE_ERROR, CUSTOM_COVER_RATIO_ERROR])).toBe(
      `・${CUSTOM_COVER_SIZE_ERROR}\n・${CUSTOM_COVER_RATIO_ERROR}`,
    );
  });

  it("validateCustomCoverFile がマジックバイトと寸法読取関数を用いて一括検証すること", async () => {
    const file = new File([JPEG_MAGIC], "cover.jpg", { type: "image/jpeg" });
    const errors = await validateCustomCoverFile(file, async () => ({
      width: 1399,
      height: 2238,
    }));

    expect(errors).toEqual([CUSTOM_COVER_RATIO_ERROR, CUSTOM_COVER_RESOLUTION_ERROR]);
  });
});
