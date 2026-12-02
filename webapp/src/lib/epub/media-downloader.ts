/**
 * @file EPUB 生成用のメディアバイナリ保存ユーティリティ。
 */
import { writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * 取得済みメディアバイナリを EPUB 一時ディレクトリへ JPEG ファイルとして保存します。
 */
export async function saveMediaBinary(
  itemId: string,
  binary: Uint8Array,
  outputDir: string,
): Promise<string> {
  const filename = `${itemId}.jpg`;
  const filePath = path.join(outputDir, filename);
  await writeFile(filePath, binary);
  return filePath;
}
