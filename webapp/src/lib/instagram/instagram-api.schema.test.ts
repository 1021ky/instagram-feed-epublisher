import { describe, expect, it } from "vitest";
import { ApiValidationError } from "@/lib/http/errors";
import {
  DEFAULT_MEDIA_MAX_COUNT,
  parseInstagramHashtagsQuery,
  parseInstagramMediaQuery,
  validateFeedFilter,
} from "@/lib/instagram/instagram-api.schema";

describe("Instagram フィード取得クエリ検証 (parseInstagramMediaQuery)", () => {
  it("クエリ未指定時はデフォルト maxCount=200 を補完すること", () => {
    expect(parseInstagramMediaQuery(new URLSearchParams())).toEqual({
      hashtag: undefined,
      startDate: undefined,
      endDate: undefined,
      maxCount: DEFAULT_MEDIA_MAX_COUNT,
    });
  });

  it("有効な全クエリパラメータを正規化して返すこと", () => {
    const params = new URLSearchParams({
      hashtag: "  100days  ",
      startDate: "2026-09-01",
      endDate: "2026-10-20",
      maxCount: "120",
      sortOrder: "asc",
    });

    expect(parseInstagramMediaQuery(params)).toEqual({
      hashtag: "100days",
      startDate: "2026-09-01",
      endDate: "2026-10-20",
      maxCount: 120,
      sortOrder: "asc",
    });
  });

  it.each([
    {
      label: "maxCount が 0",
      query: "maxCount=0",
      expectedMessage: "maxCount は 1 以上 500 以下の整数で指定してください",
    },
    {
      label: "maxCount が負数",
      query: "maxCount=-10",
      expectedMessage: "maxCount は 1 以上 500 以下の整数で指定してください",
    },
    {
      label: "maxCount が上限超過 (501)",
      query: "maxCount=501",
      expectedMessage: "maxCount は 1 以上 500 以下の整数で指定してください",
    },
    {
      label: "maxCount が小数 (10.5)",
      query: "maxCount=10.5",
      expectedMessage: "maxCount は 1 以上 500 以下の整数で指定してください",
    },
    {
      label: "maxCount が非数文字列",
      query: "maxCount=abc",
      expectedMessage: "maxCount は 1 以上 500 以下の整数で指定してください",
    },
    {
      label: "sortOrder が未定義値",
      query: "sortOrder=random",
      expectedMessage: "sortOrder の値が不正です",
    },
    {
      label: "startDate の形式不正",
      query: "startDate=2026/09/01",
      expectedMessage: "日付は YYYY-MM-DD 形式の有効な日付で指定してください",
    },
    {
      label: "endDate が存在しない暦日 (2026-02-30)",
      query: "endDate=2026-02-30",
      expectedMessage: "日付は YYYY-MM-DD 形式の有効な日付で指定してください",
    },
    {
      label: "startDate が endDate より後",
      query: "startDate=2026-10-21&endDate=2026-10-20",
      expectedMessage: "開始日は終了日以前の日付を指定してください",
    },
  ])("不正クエリ ($label) で ApiValidationError を送出すること", ({ query, expectedMessage }) => {
    const params = new URLSearchParams(query);
    expect(() => parseInstagramMediaQuery(params)).toThrow(ApiValidationError);
    expect(() => parseInstagramMediaQuery(params)).toThrow(expectedMessage);
  });
});

describe("Instagram ハッシュタグ候補クエリ検証 (parseInstagramHashtagsQuery)", () => {
  it.each([
    { label: "未指定 -> 20", query: "", expected: 20 },
    { label: "空文字 -> 20", query: "limit=", expected: 20 },
    { label: "最小値 1", query: "limit=1", expected: 1 },
    { label: "通常値 15", query: "limit=15", expected: 15 },
    { label: "最大値 50", query: "limit=50", expected: 50 },
  ])("有効な limit ($label) を整数として返すこと", ({ query, expected }) => {
    expect(parseInstagramHashtagsQuery(new URLSearchParams(query))).toEqual({ limit: expected });
  });

  it.each([
    { label: "非数文字列 (invalid)", query: "limit=invalid" },
    { label: "ゼロ (0)", query: "limit=0" },
    { label: "負数 (-5)", query: "limit=-5" },
    { label: "小数 (4.9)", query: "limit=4.9" },
    { label: "上限超過 (51)", query: "limit=51" },
    { label: "上限大幅超過 (999)", query: "limit=999" },
  ])("不正な limit ($label) で ApiValidationError を送出すること", ({ query }) => {
    const params = new URLSearchParams(query);
    expect(() => parseInstagramHashtagsQuery(params)).toThrow(ApiValidationError);
    expect(() => parseInstagramHashtagsQuery(params)).toThrow(
      "limit は 1 以上 50 以下の整数で指定してください",
    );
  });
});

describe("UI 共有フィード絞り込み検証 (validateFeedFilter)", () => {
  it.each([
    {
      label: "有効な期間と件数",
      filter: { startDate: "2026-09-01", endDate: "2026-10-20", maxCount: 200 },
      expected: null,
    },
    {
      label: "開始日と終了日が同日",
      filter: { startDate: "2026-10-20", endDate: "2026-10-20", maxCount: 200 },
      expected: null,
    },
    {
      label: "全期間（日付未指定）",
      filter: { hashtag: "", maxCount: 200 },
      expected: null,
    },
    {
      label: "開始日が終了日より後",
      filter: { startDate: "2026-10-21", endDate: "2026-10-20", maxCount: 200 },
      expected: "開始日は終了日以前の日付を指定してください",
    },
    {
      label: "存在しない日付",
      filter: { startDate: "2026-02-30", maxCount: 200 },
      expected: "日付は YYYY-MM-DD 形式の有効な日付で指定してください",
    },
  ])("$label の検証結果が期待通りであること", ({ filter, expected }) => {
    expect(validateFeedFilter(filter)).toBe(expected);
  });
});
