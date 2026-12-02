/**
 * @file EPUB 生成 API 向けクライアントラッパー。
 */
import { extractApiErrorDetail, formatApiErrorMessage } from "@/lib/client/api-client";
import type { EpubRequestBody } from "@/lib/epub/epub-request.schema";

export type { EpubRequestBody };

/**
 * EPUB メタデータのペイロード型（`EpubRequestBodySchema` の入力型から導出）。
 */
export type EpubMetadata = EpubRequestBody["metadata"];

/**
 * `requestEpub` の呼び出しオプション。
 */
export interface RequestEpubOptions {
  /** `true` の場合は認証不要のデモ用エンドポイント（`/api/epub/demo`）へ送信する（リクエストボディには含めない） */
  demoMode?: boolean;
}

/**
 * バックエンドの EPUB 生成 API（通常: `/api/epub`、デモ: `/api/epub/demo`）へリクエストし、
 * 生成された EPUB バイナリ（Blob）を返します。
 *
 * @param body 統一スキーマ（`EpubRequestBody`）に準拠したリクエストボディ
 * @param options 送信先エンドポイント切替オプション（`demoMode` は送信先 URL の選択のみに用い、JSON ボディへは含めない）
 * @returns 生成された EPUB の Blob
 */
export async function requestEpub(
  body: EpubRequestBody,
  options?: RequestEpubOptions,
): Promise<Blob> {
  const endpoint = options?.demoMode ? "/api/epub/demo" : "/api/epub";
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const detail = await extractApiErrorDetail(response);
    throw new Error(formatApiErrorMessage("EPUB生成に失敗しました", response.status, detail));
  }

  return response.blob();
}
