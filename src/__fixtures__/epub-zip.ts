/**
 * @file 実生成された EPUB（ZIP アーカイブ）の中身を外部依存なしで検証するためのテストヘルパー。
 */
import { inflateRawSync } from "node:zlib";

/** ZIP の End of Central Directory レコードのシグネチャ。 */
const EOCD_SIGNATURE = 0x06054b50;
/** ZIP の Central Directory ファイルヘッダのシグネチャ。 */
const CENTRAL_DIR_SIGNATURE = 0x02014b50;
/** ZIP の Local File ヘッダのシグネチャ。 */
const LOCAL_HEADER_SIGNATURE = 0x04034b50;

/**
 * EPUB バイナリ（ZIP）から各エントリ名と展開済み Buffer のマップを抽出します。
 */
export function readEpubEntries(buffer: Buffer): Map<string, Buffer> {
  let eocdOffset = -1;
  for (let offset = buffer.length - 22; offset >= Math.max(0, buffer.length - 65557); offset -= 1) {
    if (buffer.readUInt32LE(offset) === EOCD_SIGNATURE) {
      eocdOffset = offset;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error("EPUB (ZIP) の End of Central Directory が見つかりません");
  }

  const centralDirSize = buffer.readUInt32LE(eocdOffset + 12);
  const centralDirOffset = buffer.readUInt32LE(eocdOffset + 16);
  const entries = new Map<string, Buffer>();

  let cursor = centralDirOffset;
  const end = centralDirOffset + centralDirSize;

  while (cursor < end) {
    if (buffer.readUInt32LE(cursor) !== CENTRAL_DIR_SIGNATURE) {
      throw new Error("ZIP Central Directory ヘッダが不正です");
    }

    const compressionMethod = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const fileNameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);
    const fileName = buffer.subarray(cursor + 46, cursor + 46 + fileNameLength).toString("utf8");

    if (buffer.readUInt32LE(localHeaderOffset) !== LOCAL_HEADER_SIGNATURE) {
      throw new Error(`ZIP Local File Header が不正です: ${fileName}`);
    }
    const localNameLength = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLength + localExtraLength;
    const rawData = buffer.subarray(dataStart, dataStart + compressedSize);

    const data = compressionMethod === 0 ? Buffer.from(rawData) : inflateRawSync(rawData);
    entries.set(fileName, data);

    cursor += 46 + fileNameLength + extraLength + commentLength;
  }

  return entries;
}
