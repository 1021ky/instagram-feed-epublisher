import { describe, expect, it } from "vitest";
import {
  DEFAULT_TIME_ZONE,
  detectBrowserTimeZone,
  formatDateTimeJP,
  formatDateYYYYMMDD,
  isValidTimeZone,
} from "./date";

describe("日時フォーマット処理 (formatDateTimeJP)", () => {
  it.each([
    {
      label: "有効な ISO 8601 日時文字列",
      input: "2026-09-20T10:30:00Z",
      matchesPattern: /^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}$/,
    },
    {
      label: "不正な日時文字列（フォールバック）",
      input: "invalid-date",
      expectedExact: "invalid-date",
    },
    {
      label: "空文字列（フォールバック）",
      input: "",
      expectedExact: "",
    },
  ])("$label を期待通りに整形すること", ({ input, matchesPattern, expectedExact }) => {
    const formatted = formatDateTimeJP(input);
    if (matchesPattern) {
      expect(formatted).toMatch(matchesPattern);
    }
    if (expectedExact !== undefined) {
      expect(formatted).toBe(expectedExact);
    }
  });
});

describe("タイムゾーン妥当性検証 (isValidTimeZone)", () => {
  it.each([
    { label: "UTC", timeZone: "UTC", expected: true },
    { label: "日本標準時 (Asia/Tokyo)", timeZone: "Asia/Tokyo", expected: true },
    { label: "米国東部時間 (America/New_York)", timeZone: "America/New_York", expected: true },
    { label: "空文字", timeZone: "", expected: false },
    { label: "存在しないタイムゾーン名", timeZone: "Mars/Olympus", expected: false },
    { label: "空白のみ", timeZone: "   ", expected: false },
  ])("$label に対して $expected を返すこと", ({ timeZone, expected }) => {
    expect(isValidTimeZone(timeZone)).toBe(expected);
  });
});

describe("タイムゾーン指定の日付整形 (formatDateYYYYMMDD)", () => {
  it.each([
    {
      label: "UTC 基準でそのまま日付を出力する",
      input: "2026-09-01T16:30:00.000Z",
      timeZone: "UTC",
      expected: "2026/09/01",
    },
    {
      label: "Asia/Tokyo 変換で日付が翌日へ繰り上がる",
      input: "2026-09-01T16:30:00.000Z",
      timeZone: "Asia/Tokyo",
      expected: "2026/09/02",
    },
    {
      label: "America/New_York 変換で日付が前日へ繰り下がる",
      input: "2026-09-01T02:00:00.000Z",
      timeZone: "America/New_York",
      expected: "2026/08/31",
    },
    {
      label: "タイムゾーン未指定時は UTC 基準になる",
      input: "2026-09-01T23:59:59.000Z",
      timeZone: undefined,
      expected: "2026/09/01",
    },
    {
      label: "不正なタイムゾーン指定時は UTC へフォールバックする",
      input: "2026-09-01T16:30:00.000Z",
      timeZone: "Invalid/Zone",
      expected: "2026/09/01",
    },
    {
      label: "オフセット付き ISO 文字列 (+0000) も変換できる",
      input: "2026-09-01T15:00:00+0000",
      timeZone: "Asia/Tokyo",
      expected: "2026/09/02",
    },
    {
      label: "解釈不能な日時文字列は元の文字列をそのまま返す",
      input: "not-a-date",
      timeZone: "Asia/Tokyo",
      expected: "not-a-date",
    },
    {
      label: "空文字列は空文字列のまま返す",
      input: "",
      timeZone: "Asia/Tokyo",
      expected: "",
    },
  ])("$label こと", ({ input, timeZone, expected }) => {
    expect(formatDateYYYYMMDD(input, timeZone)).toBe(expected);
  });
});

describe("ブラウザのタイムゾーン取得 (detectBrowserTimeZone)", () => {
  it("有効な IANA タイムゾーンまたはデフォルト UTC を返すこと", () => {
    const tz = detectBrowserTimeZone();
    expect(typeof tz).toBe("string");
    expect(tz.length).toBeGreaterThan(0);
    expect(isValidTimeZone(tz) || tz === DEFAULT_TIME_ZONE).toBe(true);
  });
});
