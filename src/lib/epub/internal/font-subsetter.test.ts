/**
 * @file 埋め込み用日本語 TTF フォント動的サブセット化モジュールの単体テスト。
 */
import { existsSync, statSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolveFontPath } from "./cover-renderer";
import { buildSubsetCharacterSet, createSubsetFonts } from "./font-subsetter";

/** テスト実行中に作成した一時ディレクトリ一覧 */
const tempDirs: string[] = [];

/**
 * テスト用の一時ディレクトリを作成し後片付け対象へ登録します。
 */
async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "font-subsetter-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    await rm(dir, { recursive: true, force: true });
  }
});

describe("サブセット対象文字集合構築 (buildSubsetCharacterSet)", () => {
  it("入力テキストの重複を除きつつ ASCII と日本語基本記号を常時含むこと", () => {
    const chars = buildSubsetCharacterSet("京都京都の写真集 2026");

    expect(chars).toContain("京");
    expect(chars).toContain("都");
    expect(chars).toContain("写");
    expect(chars).toContain("A");
    expect(chars).toContain("0");
    expect(chars).toContain("。");
    expect(chars).toContain("Instagramで元の投稿を見る"[0]);
    expect(chars.split("京").length - 1).toBe(1);
  });
});

describe("動的 TTF フォントサブセット生成 (createSubsetFonts)", () => {
  it("収録テキストから軽量な Regular / Bold の TTF サブセットファイルを生成すること", async () => {
    const tempDir = await createTempDir();
    const originalRegularSize = statSync(resolveFontPath("NotoSansJP-Regular.ttf")).size;
    const originalBoldSize = statSync(resolveFontPath("NotoSansJP-Bold.ttf")).size;

    const result = await createSubsetFonts("Post 1: 2026/09/01 京都の桜と珈琲の記録", tempDir);

    expect(result.isSubsetted).toBe(true);
    expect(result.fontPaths).toHaveLength(2);
    expect(result.fontPaths[0]).toBe(path.join(tempDir, "fonts", "NotoSansJP-Regular.ttf"));
    expect(result.fontPaths[1]).toBe(path.join(tempDir, "fonts", "NotoSansJP-Bold.ttf"));

    for (const fontPath of result.fontPaths) {
      expect(existsSync(fontPath)).toBe(true);
      const buffer = await readFile(fontPath);
      // TrueType sfnt ヘッダー (0x00010000 または 'true') を持つ有効な TTF であること
      const magic = buffer.readUInt32BE(0);
      expect([0x00010000, 0x74727565]).toContain(magic);
    }

    const subsetRegularSize = statSync(result.fontPaths[0]!).size;
    const subsetBoldSize = statSync(result.fontPaths[1]!).size;
    expect(subsetRegularSize).toBeLessThan(originalRegularSize * 0.1);
    expect(subsetBoldSize).toBeLessThan(originalBoldSize * 0.1);
  });

  it("空文字入力でも基本文字セットを含む有効な TTF サブセットを生成すること", async () => {
    const tempDir = await createTempDir();

    const result = await createSubsetFonts("", tempDir);

    expect(result.isSubsetted).toBe(true);
    expect(result.fontPaths).toHaveLength(2);
    expect(statSync(result.fontPaths[0]!).size).toBeGreaterThan(1000);
    expect(statSync(result.fontPaths[1]!).size).toBeGreaterThan(1000);
  });

  it("サブセット生成が失敗した場合は元の TTF フォントパスへフォールバックすること", async () => {
    const tempDir = await createTempDir();

    const result = await createSubsetFonts("フォールバック検証", tempDir, {
      subsetter: async () => {
        throw new Error("simulated wasm failure");
      },
    });

    expect(result.isSubsetted).toBe(false);
    expect(result.fontPaths).toEqual([
      resolveFontPath("NotoSansJP-Regular.ttf"),
      resolveFontPath("NotoSansJP-Bold.ttf"),
    ]);
  });
});
