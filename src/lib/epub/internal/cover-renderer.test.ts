/**
 * @file EPUB 表紙画像レンダラー（1600x2560・明るい背景テーマ枠線）の単体テスト。
 */
import { existsSync, statSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import { EpubRequestValidationError } from "../epub-request.schema";
import type { CoverThemeId } from "../types";
import {
  buildCoverElement,
  loadFonts,
  renderCoverJpg,
  renderCoverSvg,
  resolveFontPath,
} from "./cover-renderer";

/** テスト実行中に作成した一時ディレクトリ一覧 */
const tempDirs: string[] = [];

/**
 * テスト用の一時出力ディレクトリを作成して後片付け対象へ登録します。
 */
async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cover-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    await rm(dir, { recursive: true, force: true });
  }
});

describe("EPUB 表紙画像レンダラー (cover-renderer)", () => {
  it("resolveFontPath はフォントのパスを解決する", () => {
    const fontPath = resolveFontPath("NotoSansJP-Bold.woff2");
    expect(fontPath).toContain("NotoSansJP-Bold.woff2");
    expect(existsSync(fontPath)).toBe(true);
    expect(existsSync(resolveFontPath("NotoSansJP-Bold.ttf"))).toBe(false);
  });

  it("loadFonts は Noto Sans JP フォントの ArrayBuffer を返す", async () => {
    const fonts = await loadFonts();
    expect(fonts.bold.byteLength).toBeGreaterThan(0);
    expect(fonts.regular.byteLength).toBeGreaterThan(0);
  });

  it.each<{
    label: string;
    themeId: CoverThemeId;
    expectedBg: string;
    expectBorder: boolean;
  }>([
    {
      label: "白テーマ（明るい背景・枠線あり）",
      themeId: "white",
      expectedBg: "#f8fafc",
      expectBorder: true,
    },
    {
      label: "アイボリーテーマ（明るい背景・枠線あり）",
      themeId: "ivory",
      expectedBg: "#f5efe2",
      expectBorder: true,
    },
    {
      label: "濃紺テーマ（暗い背景・枠線なし）",
      themeId: "navy",
      expectedBg: "#0f172a",
      expectBorder: false,
    },
    {
      label: "紫テーマ（暗い背景・枠線なし）",
      themeId: "purple",
      expectedBg: "#1e1b4b",
      expectBorder: false,
    },
  ])(
    "buildCoverElement が $label に応じた配色・サイズ・枠線を反映すること",
    ({ themeId, expectedBg, expectBorder }) => {
      const element = buildCoverElement(
        {
          title: "Title",
          subtitle: "Subtitle",
          author: "Author",
          contact: "",
          instagramUrl: "https://instagram.com",
        },
        themeId,
      );

      expect(element.type).toBe("div");
      const rootProps = element.props as {
        lang: string;
        style: {
          width: string;
          height: string;
          backgroundColor: string;
          boxSizing: string;
          border?: string;
        };
        children: {
          props: {
            style: {
              boxSizing?: string;
              boxShadow?: string;
              borderRight?: string;
              borderBottom?: string;
              borderLeft?: string;
            };
          };
        };
      };
      expect(rootProps.style.width).toBe("1600px");
      expect(rootProps.style.height).toBe("2560px");
      expect(rootProps.lang).toBe("ja-JP");
      expect(rootProps.style.boxSizing).toBe("border-box");
      expect(rootProps.style.backgroundColor).toBe(expectedBg);
      expect(Boolean(rootProps.style.border)).toBe(expectBorder);
      expect(rootProps.children.props.style.boxSizing).toBe("border-box");
      expect(rootProps.children.props.style.boxShadow).toBeUndefined();
      expect(rootProps.children.props.style.borderRight).toContain("2px solid");
      expect(rootProps.children.props.style.borderBottom).toContain("2px solid");
      expect(rootProps.children.props.style.borderLeft).toContain("2px solid");
    },
  );

  it("renderCoverSvg は Satori を用いて 1600x2560 の SVG 文字列を生成する", async () => {
    const svg = await renderCoverSvg(
      {
        title: "テスト書籍",
        subtitle: "サブタイトル",
        author: "著者名",
        contact: "",
        instagramUrl: "https://instagram.com/test",
        coverTheme: "navy",
      },
      "navy",
    );

    expect(svg).toContain("<svg");
    expect(svg).toContain('width="1600"');
    expect(svg).toContain('height="2560"');
    expect(svg).not.toContain("<filter");
  });

  it.each<{
    label: string;
    themeId: CoverThemeId;
  }>([
    { label: "濃紺テーマ", themeId: "navy" },
    { label: "スレートテーマ", themeId: "slate" },
    { label: "アイボリーテーマ", themeId: "ivory" },
    { label: "白テーマ", themeId: "white" },
    { label: "紫テーマ", themeId: "purple" },
  ])("$label でも日本語の表紙 SVG を生成すること", async ({ themeId }) => {
    const svg = await renderCoverSvg(
      {
        title: "髙﨑の写真集『東京・京都』",
        subtitle: "かな・漢字・記号 ABC 123",
        author: "著者名",
        contact: "",
        instagramUrl: "https://instagram.com/example",
      },
      themeId,
    );

    expect(svg).toContain("<svg");
    expect(svg).toContain('width="1600"');
    expect(svg).toContain('height="2560"');
    expect(svg).toContain("<path");
  });

  it("renderCoverJpg は 1600x2560 の sRGB JPEG 表紙画像を生成してパスを返す", async () => {
    const tempDir = await createTempDir();

    const coverPath = await renderCoverJpg(
      {
        title: "Test Book",
        subtitle: "Subtitle",
        author: "Author",
        contact: "",
        instagramUrl: "https://instagram.com",
        coverTheme: "white",
      },
      tempDir,
    );

    expect(coverPath).toBe(path.join(tempDir, "cover.jpg"));
    expect(existsSync(coverPath)).toBe(true);
    expect(statSync(coverPath).size).toBeGreaterThan(1000);

    const metadata = await sharp(coverPath).metadata();
    expect(metadata.format).toBe("jpeg");
    expect(metadata.width).toBe(1600);
    expect(metadata.height).toBe(2560);
    expect(metadata.space).toBe("srgb");
  });

  it("renderCoverJpg は 1600x2560 を維持しつつ品質 90 の未最適化出力より軽量な JPEG を生成する", async () => {
    const tempDir = await createTempDir();
    const coverMetadata = {
      title: "写真集 2026",
      subtitle: "軽量化された表紙の検証",
      author: "著者名",
      contact: "",
      instagramUrl: "https://instagram.com/example",
      coverTheme: "navy" as const,
    };
    const svg = await renderCoverSvg(coverMetadata, "navy");
    const quality90Buffer = await sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer();

    const coverPath = await renderCoverJpg(coverMetadata, tempDir, "navy");
    const optimizedSize = statSync(coverPath).size;

    expect(optimizedSize).toBeLessThan(quality90Buffer.length);
  });

  it("カスタム表紙 Data URL から 1600x2560 の sRGB JPEG を生成し、透過 PNG は白背景で合成すること", async () => {
    const tempDir = await createTempDir();
    const transparentPng = await sharp({
      create: {
        width: 1400,
        height: 2240,
        channels: 4,
        background: { r: 255, g: 0, b: 0, alpha: 0 },
      },
    })
      .png()
      .toBuffer();
    const dataUrl = `data:image/png;base64,${transparentPng.toString("base64")}`;

    const coverPath = await renderCoverJpg(
      {
        title: "Custom Cover Book",
        author: "Author",
        contact: "",
        instagramUrl: "",
      },
      tempDir,
      "navy",
      dataUrl,
    );

    const metadata = await sharp(coverPath).metadata();
    expect(metadata.format).toBe("jpeg");
    expect(metadata.width).toBe(1600);
    expect(metadata.height).toBe(2560);
    expect(metadata.space).toBe("srgb");
    expect(metadata.exif).toBeUndefined();

    const { data: rawPixels } = await sharp(coverPath).raw().toBuffer({ resolveWithObject: true });
    // 透過領域が白背景 (#ffffff) へ合成されていること
    expect(rawPixels[0]).toBeGreaterThan(245);
    expect(rawPixels[1]).toBeGreaterThan(245);
    expect(rawPixels[2]).toBeGreaterThan(245);
  });

  it.each([
    {
      label: "比率不一致 (1600x2561)",
      width: 1600,
      height: 2561,
      expectedMessage: "画像は横1 : 縦1.6の比率にしてください。",
    },
    {
      label: "最小解像度未満 (1395x2232)",
      width: 1395,
      height: 2232,
      expectedMessage: "画像解像度は1400 × 2240px〜3200 × 5120pxの範囲にしてください。",
    },
    {
      label: "最大解像度超過 (3205x5128)",
      width: 3205,
      height: 5128,
      expectedMessage: "画像解像度は1400 × 2240px〜3200 × 5120pxの範囲にしてください。",
    },
  ])(
    "カスタム表紙のサーバー再検証で $label の場合にエラーを送出すること",
    async ({ width, height, expectedMessage }) => {
      const tempDir = await createTempDir();
      const buffer = await sharp({
        create: {
          width,
          height,
          channels: 3,
          background: { r: 20, g: 40, b: 80 },
        },
      })
        .jpeg()
        .toBuffer();
      const dataUrl = `data:image/jpeg;base64,${buffer.toString("base64")}`;

      await expect(
        renderCoverJpg(
          { title: "Invalid", author: "", contact: "", instagramUrl: "" },
          tempDir,
          "navy",
          dataUrl,
        ),
      ).rejects.toThrow(EpubRequestValidationError);
      await expect(
        renderCoverJpg(
          { title: "Invalid", author: "", contact: "", instagramUrl: "" },
          tempDir,
          "navy",
          dataUrl,
        ),
      ).rejects.toThrow(expectedMessage);
    },
  );
});
