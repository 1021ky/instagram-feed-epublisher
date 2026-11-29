import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import {
  buildCoverElement,
  loadFonts,
  renderCoverJpg,
  renderCoverSvg,
  resolveFontPath,
} from "./cover-renderer";

describe("EPUB 表紙画像レンダラー (cover-renderer)", () => {
  it("resolveFontPath はフォントのパスを解決する", () => {
    const fontPath = resolveFontPath("NotoSansJP-Bold.ttf");
    expect(fontPath).toContain("NotoSansJP-Bold.ttf");
  });

  it("loadFonts は Noto Sans JP フォントの ArrayBuffer を返す", async () => {
    const fonts = await loadFonts();
    expect(fonts.bold.byteLength).toBeGreaterThan(0);
    expect(fonts.regular.byteLength).toBeGreaterThan(0);
  });

  it("buildCoverElement はメタデータとテーマスタイルを含む React 要素を生成する", () => {
    const element = buildCoverElement({
      title: "Title",
      subtitle: "Subtitle",
      author: "Author",
      contact: "",
      instagramUrl: "https://instagram.com",
      coverTheme: "ivory",
    });

    expect(element.type).toBe("div");
    const rootProps = element.props as { style: { backgroundColor: string } };
    expect(rootProps.style.backgroundColor).toBe("#f5efe2");
  });

  it("buildCoverElement は選択テーマの配色を反映する", () => {
    const element = buildCoverElement(
      {
        title: "Title",
        author: "Author",
        contact: "",
        instagramUrl: "https://instagram.com",
      },
      "purple",
    );

    const rootProps = element.props as { style: { backgroundColor: string } };
    expect(rootProps.style.backgroundColor).toBe("#1e1b4b");
  });

  it("renderCoverSvg は Satori を用いて 1200x1600 の SVG 文字列を生成する", async () => {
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
    expect(svg).toContain('width="1200"');
    expect(svg).toContain('height="1600"');
  });

  it("renderCoverJpg は表紙画像のパスを返し JPG ファイルを生成する", async () => {
    const os = await import("node:os");
    const fsPromises = await import("node:fs/promises");
    const fs = await import("node:fs");
    const tempDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), "cover-test-"));

    try {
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
      expect(fs.existsSync(coverPath)).toBe(true);
      const stats = fs.statSync(coverPath);
      expect(stats.size).toBeGreaterThan(1000);

      const metadata = await sharp(coverPath).metadata();
      expect(metadata.format).toBe("jpeg");
      expect(metadata.width).toBe(1200);
      expect(metadata.height).toBe(1600);
    } finally {
      await fsPromises.rm(tempDir, { recursive: true, force: true });
    }
  });

  it("renderCoverJpg は 1200x1600 を維持しつつ品質 90 の未最適化出力より軽量な JPEG を生成する", async () => {
    const os = await import("node:os");
    const fsPromises = await import("node:fs/promises");
    const fs = await import("node:fs");
    const tempDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), "cover-opt-test-"));

    try {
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
      const optimizedSize = fs.statSync(coverPath).size;

      expect(optimizedSize).toBeLessThan(quality90Buffer.length);
    } finally {
      await fsPromises.rm(tempDir, { recursive: true, force: true });
    }
  });
});
