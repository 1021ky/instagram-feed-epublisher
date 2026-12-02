/**
 * @file EPUB 用メディアバイナリ保存ユーティリティの単体テスト。
 */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { saveMediaBinary } from "./media-downloader";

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

afterEach(async () => {
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    await rm(dir, { recursive: true, force: true });
  }
});

describe("EPUB 用メディア保存 (saveMediaBinary)", () => {
  it("メディアIDをファイル名にして JPEG ファイルを保存し保存先パスを返す", async () => {
    const outputDir = await createTempDir();
    const content = Buffer.from("image-bytes");

    const filePath = await saveMediaBinary("post-1", content, outputDir);

    expect(filePath).toBe(path.join(outputDir, "post-1.jpg"));
    await expect(readFile(filePath)).resolves.toEqual(content);
  });
});
