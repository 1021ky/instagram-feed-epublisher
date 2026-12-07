/**
 * @file 日時・タイムゾーン変換およびフォーマット用汎用ユーティリティ。
 */

/** タイムゾーン未指定・不正時の既定タイムゾーン（UTC） */
export const DEFAULT_TIME_ZONE = "UTC";

/**
 * ISO 8601 形式の日時文字列を `YYYY/MM/DD HH:mm` 形式に変換します。
 * 解釈できない文字列が渡された場合は入力値をそのまま返します。
 */
export function formatDateTimeJP(isoString: string): string {
  try {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) {
      return isoString;
    }

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");

    return `${year}/${month}/${day} ${hours}:${minutes}`;
  } catch {
    return isoString;
  }
}

/**
 * 指定された文字列が有効な IANA タイムゾーン識別子かどうかを判定します。
 */
export function isValidTimeZone(timeZone: string): boolean {
  const trimmed = timeZone.trim();
  if (!trimmed) {
    return false;
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

/**
 * 実行環境（ブラウザ等）の現在の IANA タイムゾーン識別子を取得します。
 * 取得できない場合は `UTC` へフォールバックします。
 */
export function detectBrowserTimeZone(): string {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return resolved && isValidTimeZone(resolved) ? resolved : DEFAULT_TIME_ZONE;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/**
 * UTC 等の ISO 8601 日時文字列を指定タイムゾーンの `YYYY/MM/DD` 形式へ変換します。
 * 解釈できない日時文字列の場合は元の文字列をそのまま返し、不正なタイムゾーンは `UTC` へフォールバックします。
 */
export function formatDateYYYYMMDD(isoString: string, timeZone?: string): string {
  const timestamp = Date.parse(isoString);
  if (Number.isNaN(timestamp)) {
    return isoString;
  }

  const resolvedTimeZone =
    timeZone && isValidTimeZone(timeZone) ? timeZone.trim() : DEFAULT_TIME_ZONE;

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: resolvedTimeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(timestamp));

  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;

  if (!year || !month || !day) {
    return isoString;
  }

  return `${year}/${month}/${day}`;
}
