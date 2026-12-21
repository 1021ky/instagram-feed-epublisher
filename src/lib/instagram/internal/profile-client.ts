/**
 * @file Instagram `/me` エンドポイントから認証済みユーザープロフィールを取得する低レベルクライアント。
 */
import { type MetaApiRetryOptions, requestMetaGraphApi } from "./meta-api-client";

const PROFILE_ENDPOINT_PATH = "/me";

/** 著者紹介ページ向けに要求する `/me` フィールド一覧 */
export const AUTHOR_PROFILE_FIELDS = "id,username,profile_picture_url";

/**
 * Instagram `/me` エンドポイントが返すプロフィール情報。
 */
export interface InstagramProfile {
  /** ユーザー ID */
  id: string;
  /** ユーザーネーム（'@' なし） */
  username: string;
  /** プロフィール画像 URL（未設定アカウントでは省略または空文字になる場合がある） */
  profile_picture_url?: string;
}

/**
 * Instagram Graph API `/me` から認証済みユーザーのプロフィール（アイコン URL 含む）を取得する。
 *
 * @param accessToken - Instagram アクセストークン
 * @param options - タイムアウト・リトライ設定（任意）
 * @returns 取得したプロフィール情報
 */
export async function fetchGraphProfile(
  accessToken: string,
  options?: MetaApiRetryOptions,
): Promise<InstagramProfile> {
  return requestMetaGraphApi<InstagramProfile>({
    path: PROFILE_ENDPOINT_PATH,
    accessToken,
    queryParams: {
      fields: AUTHOR_PROFILE_FIELDS,
    },
    timeoutMs: options?.timeoutMs,
    retries: options?.retries,
    minRetryDelayMs: options?.minRetryDelayMs,
    maxRetryDelayMs: options?.maxRetryDelayMs,
    randomizeRetry: options?.randomizeRetry,
  });
}
