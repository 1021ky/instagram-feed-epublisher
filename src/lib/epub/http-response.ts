/**
 * @file EPUB生成API向けのバイナリダウンロードレスポンス生成ヘルパー。
 */
import { NextResponse } from "next/server";

/**
 * EPUBバイナリのダウンロードレスポンスを生成します。
 */
export function createEpubDownloadResponse(buffer: Buffer, filename: string): NextResponse {
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/epub+zip",
      "Content-Disposition": `attachment; filename=${filename}`,
    },
  });
}
