/**
 * @file 著者紹介ページ用の Instagram プロフィールアイコン取得サービス。
 *
 * `/me` の `profile_picture_url` 取得と CDN バイナリ取得を自動リトライ付きで実行し、
 * アイコン未設定時は `null` で継続、認証失効・一時障害時は利用者向けメッセージ付きの
 * `InstagramGraphApiError` へ変換して早期中断する。
 */
import pRetry, { AbortError } from "p-retry";
import { getLogger } from "@/lib/logger";
import {
  DEFAULT_MAX_RETRY_DELAY_MS,
  DEFAULT_MIN_RETRY_DELAY_MS,
  DEFAULT_RETRY_COUNT,
  DEFAULT_TIMEOUT_MS,
  InstagramGraphApiError,
  type MetaApiRetryOptions,
  redactAccessToken,
} from "./internal/meta-api-client";
import { fetchGraphProfile } from "./internal/profile-client";

const logger = getLogger("instagram.profile");

/** 認証失効（401 / Meta error code 190 等）時に利用者へ表示する再ログイン案内メッセージ */
export const AUTHOR_AVATAR_AUTH_EXPIRED_MESSAGE =
  "Instagram の認証有効期限が切れました。再度ログインしてからお試しください。";

/** 一時障害等でアイコン取得に失敗した際に利用者へ表示する再試行案内メッセージ */
export const AUTHOR_AVATAR_FETCH_FAILED_MESSAGE =
  "プロフィールアイコンの取得に失敗しました。入力内容は保持されていますので、少し時間をおいて再度「本を作成してダウンロード」をお試しください。";

/** 著者紹介ページ用プロフィールアイコンバイナリを取得する依存ポート型（未設定時は `null`） */
export type FetchAuthorAvatar = () => Promise<Buffer | null>;

/** HTTP ステータスがリトライ可能な一時障害かどうかを判定する */
const RETRYABLE_AVATAR_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

/**
 * プロフィールアイコン CDN 取得失敗を構造化ログに記録し、利用者向けメッセージ付きエラーへ変換する。
 */
function toUserFriendlyProfileError(error: unknown, accessToken: string): InstagramGraphApiError {
  if (error instanceof InstagramGraphApiError) {
    const isAuthError = error.kind === "auth";
    logger.error("著者プロフィールアイコンの取得に失敗しました", {
      status: error.status,
      kind: error.kind,
      code: error.code,
      fbtraceId: error.fbtraceId,
    });
    return new InstagramGraphApiError({
      message: isAuthError
        ? AUTHOR_AVATAR_AUTH_EXPIRED_MESSAGE
        : AUTHOR_AVATAR_FETCH_FAILED_MESSAGE,
      status: error.status,
      kind: error.kind,
      code: error.code,
      subcode: error.subcode,
      isTransient: error.isTransient,
      fbtraceId: error.fbtraceId,
      retryAfterMs: error.retryAfterMs,
      cause: error,
    });
  }

  const rawMessage = error instanceof Error ? error.message : String(error);
  logger.error("著者プロフィールアイコン取得中に予期せぬエラーが発生しました", {
    error: redactAccessToken(rawMessage, accessToken),
  });
  return new InstagramGraphApiError({
    message: AUTHOR_AVATAR_FETCH_FAILED_MESSAGE,
    status: 502,
    kind: "upstream",
    isTransient: true,
    cause: error,
  });
}

/**
 * 指定 URL からプロフィールアイコン画像のバイナリをリトライ付きで取得する。
 */
async function downloadAvatarBinaryWithRetry(
  avatarUrl: string,
  accessToken: string,
  options?: MetaApiRetryOptions,
): Promise<Buffer> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retries = options?.retries ?? DEFAULT_RETRY_COUNT;
  const minRetryDelayMs = options?.minRetryDelayMs ?? DEFAULT_MIN_RETRY_DELAY_MS;
  const maxRetryDelayMs = options?.maxRetryDelayMs ?? DEFAULT_MAX_RETRY_DELAY_MS;
  const randomizeRetry = options?.randomizeRetry ?? true;

  return pRetry(
    async () => {
      let response: Response;
      try {
        response = await fetch(avatarUrl, {
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        const isTimeout =
          err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
        throw new InstagramGraphApiError({
          message: isTimeout ? "Avatar CDN fetch timed out" : "Avatar CDN network error",
          status: isTimeout ? 504 : 502,
          kind: isTimeout ? "timeout" : "network",
          isTransient: true,
          cause: err,
        });
      }

      if (!response.ok) {
        const isRetryable = RETRYABLE_AVATAR_STATUSES.has(response.status);
        const graphError = new InstagramGraphApiError({
          message: `Avatar CDN HTTP error: ${response.status}`,
          status: response.status,
          kind: response.status === 408 || response.status === 504 ? "timeout" : "upstream",
          isTransient: isRetryable,
        });
        if (!isRetryable) {
          throw new AbortError(graphError);
        }
        throw graphError;
      }

      return Buffer.from(await response.arrayBuffer());
    },
    {
      retries,
      factor: 2,
      minTimeout: minRetryDelayMs,
      maxTimeout: maxRetryDelayMs,
      randomize: randomizeRetry,
      onFailedAttempt: ({ error, attemptNumber, retriesLeft }) => {
        if (retriesLeft === 0) {
          logger.error("プロフィールアイコン CDN 取得がリトライ上限を超えました", {
            attemptNumber,
            status: error instanceof InstagramGraphApiError ? error.status : undefined,
            kind: error instanceof InstagramGraphApiError ? error.kind : undefined,
            error: redactAccessToken(error.message, accessToken),
          });
        }
      },
    },
  );
}

/**
 * Instagram アクセストークンから最新の著者プロフィールアイコンバイナリを取得する。
 * アイコン未設定アカウント（`profile_picture_url` が空または未返却）では `null` を返して続行する。
 *
 * @param accessToken - Instagram アクセストークン
 * @param options - タイムアウト・リトライ設定（任意）
 * @returns アイコン画像バイナリ（未設定時は `null`）
 */
export async function fetchAuthorAvatarBinary(
  accessToken: string,
  options?: MetaApiRetryOptions,
): Promise<Buffer | null> {
  try {
    const profile = await fetchGraphProfile(accessToken, options);
    const avatarUrl = profile.profile_picture_url?.trim();
    if (!avatarUrl) {
      logger.warn("プロフィール画像 URL が未設定のためアイコンなしで続行します");
      return null;
    }
    return await downloadAvatarBinaryWithRetry(avatarUrl, accessToken, options);
  } catch (error) {
    throw toUserFriendlyProfileError(error, accessToken);
  }
}
