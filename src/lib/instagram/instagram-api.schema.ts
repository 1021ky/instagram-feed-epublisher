/**
 * @file Instagram 関連 BFF API（`/api/instagram/media`, `/api/instagram/hashtags`）向けの Zod v4 スキーマ・クエリパーサー・UI 共有バリデーション。
 */
import { z } from "zod";
import { ApiValidationError } from "@/lib/http";
import { DEFAULT_HASHTAG_LIMIT, MAX_HASHTAG_LIMIT } from "./hashtag-service";
import type { FeedFilter } from "./types";

/** フィード取得 API のデフォルト最大取得件数 */
export const DEFAULT_MEDIA_MAX_COUNT = 200;
/** フィード取得 API で指定可能な最大取得件数上限 */
export const MAX_MEDIA_MAX_COUNT = 500;

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const STRICT_INTEGER_PATTERN = /^-?\d+$/;

/**
 * `YYYY-MM-DD` 文字列が実在する暦日であるかを判定する。
 */
function isValidCalendarDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) {
    return false;
  }
  const [yearStr, monthStr, dayStr] = value.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/**
 * `YYYY-MM-DD` 形式の日付文字列 Zod スキーマ。
 */
export const IsoDateStringSchema = z
  .string()
  .refine(isValidCalendarDate, {
    message: "日付は YYYY-MM-DD 形式の有効な日付で指定してください",
  })
  .meta({
    description: "YYYY-MM-DD 形式の日付",
    examples: ["2026-09-01"],
  });

/**
 * 投稿並び順の Zod スキーマ（API クエリ・EPUB 生成双方で共有）。
 */
export const SortOrderSchema = z
  .enum(["asc", "desc"], {
    error: "sortOrder の値が不正です",
  })
  .meta({
    id: "EpubSortOrder",
    description: "投稿の並び順（asc: 古い順 / desc: 新しい順）",
    examples: ["desc"],
  });

/**
 * カルーセル投稿内の子メディア項目 Zod スキーマ。
 */
export const InstagramMediaChildSchema = z
  .object({
    id: z
      .string()
      .min(1)
      .meta({
        description: "子メディアID",
        examples: ["17895695668004551"],
      }),
    media_type: z.enum(["IMAGE", "VIDEO"]).meta({
      description: "子メディア種別",
      examples: ["IMAGE"],
    }),
    media_url: z
      .string()
      .optional()
      .meta({
        description: "子メディアのURL",
        examples: ["https://example.com/media-child.jpg"],
      }),
    thumbnail_url: z
      .string()
      .optional()
      .meta({
        description: "動画子メディアのサムネイルURL",
        examples: ["https://example.com/media-child-thumb.jpg"],
      }),
  })
  .meta({
    id: "InstagramMediaChild",
    description: "カルーセル投稿に含まれる子メディア項目",
  });

/**
 * 正規化済み Instagram メディア項目の Zod スキーマ。
 */
export const InstagramMediaItemSchema = z
  .object({
    id: z
      .string()
      .min(1)
      .meta({
        description: "Instagram メディアID",
        examples: ["17895695668004550"],
      }),
    caption: z
      .string()
      .optional()
      .meta({
        description: "投稿キャプション本文",
        examples: ["#100日チャレンジ Day 1"],
      }),
    media_type: z
      .enum(["IMAGE", "VIDEO", "CAROUSEL_ALBUM"])
      .optional()
      .meta({
        description: "メディア種別",
        examples: ["IMAGE"],
      }),
    media_url: z
      .string()
      .optional()
      .meta({
        description: "メディア表示URL",
        examples: ["https://example.com/post-1.jpg"],
      }),
    thumbnail_url: z
      .string()
      .optional()
      .meta({
        description: "動画投稿時のサムネイルURL",
        examples: ["https://example.com/post-1-thumb.jpg"],
      }),
    permalink: z
      .string()
      .min(1)
      .meta({
        description: "Instagram 投稿パーマリンク",
        examples: ["https://www.instagram.com/p/example1/"],
      }),
    timestamp: z
      .string()
      .min(1)
      .meta({
        description: "投稿日時（ISO 8601 形式）",
        examples: ["2026-10-20T09:00:00.000Z"],
      }),
    children: z
      .object({
        data: z.array(InstagramMediaChildSchema),
      })
      .optional()
      .meta({
        description: "カルーセル投稿の子メディア一覧",
      }),
  })
  .meta({
    id: "InstagramMediaItem",
    description: "Instagram の投稿メディア情報",
  });

/**
 * `GET /api/instagram/media` クエリパラメータの Zod スキーマ（UI 絞り込み検証とも共有）。
 */
export const InstagramMediaQuerySchema = z
  .object({
    hashtag: z
      .string()
      .trim()
      .min(1)
      .optional()
      .meta({
        description: "絞り込み対象のハッシュタグ（先頭 # 任意）",
        examples: ["100日チャレンジ"],
      }),
    startDate: IsoDateStringSchema.optional().meta({
      description: "取得開始日（YYYY-MM-DD）",
      examples: ["2026-09-01"],
    }),
    endDate: IsoDateStringSchema.optional().meta({
      description: "取得終了日（YYYY-MM-DD）",
      examples: ["2026-10-20"],
    }),
    maxCount: z
      .int({
        error: `maxCount は 1 以上 ${MAX_MEDIA_MAX_COUNT} 以下の整数で指定してください`,
      })
      .min(1, `maxCount は 1 以上 ${MAX_MEDIA_MAX_COUNT} 以下の整数で指定してください`)
      .max(
        MAX_MEDIA_MAX_COUNT,
        `maxCount は 1 以上 ${MAX_MEDIA_MAX_COUNT} 以下の整数で指定してください`,
      )
      .default(DEFAULT_MEDIA_MAX_COUNT)
      .meta({
        description: `取得する最大投稿件数（1〜${MAX_MEDIA_MAX_COUNT}、デフォルト: ${DEFAULT_MEDIA_MAX_COUNT}）`,
        examples: [DEFAULT_MEDIA_MAX_COUNT],
      }),
    sortOrder: SortOrderSchema.optional(),
  })
  .superRefine((val, ctx) => {
    if (val.startDate && val.endDate && val.startDate > val.endDate) {
      ctx.addIssue({
        code: "custom",
        path: ["startDate"],
        message: "開始日は終了日以前の日付を指定してください",
      });
    }
  })
  .meta({
    id: "InstagramMediaQuery",
    description: "投稿一覧取得 API のクエリパラメータ",
  });

/**
 * `GET /api/instagram/media` 成功レスポンスの Zod スキーマ。
 */
export const InstagramMediaResponseSchema = z
  .object({
    items: z.array(InstagramMediaItemSchema).meta({
      description: "絞り込み・並び替え済みの Instagram 投稿一覧",
    }),
  })
  .meta({
    id: "InstagramMediaResponse",
    description: "投稿一覧取得 API のレスポンス",
  });

/**
 * `GET /api/instagram/hashtags` クエリパラメータの Zod スキーマ。
 */
export const InstagramHashtagsQuerySchema = z
  .object({
    limit: z
      .int({
        error: `limit は 1 以上 ${MAX_HASHTAG_LIMIT} 以下の整数で指定してください`,
      })
      .min(1, `limit は 1 以上 ${MAX_HASHTAG_LIMIT} 以下の整数で指定してください`)
      .max(MAX_HASHTAG_LIMIT, `limit は 1 以上 ${MAX_HASHTAG_LIMIT} 以下の整数で指定してください`)
      .default(DEFAULT_HASHTAG_LIMIT)
      .meta({
        description: `返却するハッシュタグ候補の最大件数（1〜${MAX_HASHTAG_LIMIT}、デフォルト: ${DEFAULT_HASHTAG_LIMIT}）`,
        examples: [DEFAULT_HASHTAG_LIMIT],
      }),
  })
  .meta({
    id: "InstagramHashtagsQuery",
    description: "ハッシュタグ候補取得 API のクエリパラメータ",
  });

/**
 * ハッシュタグ候補単体の Zod スキーマ。
 */
export const HashtagSuggestionSchema = z
  .object({
    tag: z
      .string()
      .min(1)
      .meta({
        description: "先頭 # を除いた正規化済みハッシュタグ文字列",
        examples: ["100日チャレンジ"],
      }),
    count: z
      .int()
      .min(1)
      .meta({
        description: "対象スキャン範囲内でこのタグが出現した投稿数",
        examples: [12],
      }),
    lastUsedAt: z
      .string()
      .min(1)
      .meta({
        description: "このタグが最後に使用された投稿のタイムスタンプ（ISO 8601）",
        examples: ["2026-10-20T09:00:00.000Z"],
      }),
  })
  .meta({
    id: "HashtagSuggestion",
    description: "投稿キャプションから集計されたハッシュタグ候補",
  });

/**
 * `GET /api/instagram/hashtags` 成功レスポンスの Zod スキーマ。
 */
export const InstagramHashtagsResponseSchema = z
  .object({
    hashtags: z.array(HashtagSuggestionSchema).meta({
      description: "出現投稿数順のハッシュタグ候補一覧",
    }),
    scannedPosts: z
      .int()
      .min(0)
      .meta({
        description: "集計対象としてスキャンした投稿件数",
        examples: [50],
      }),
  })
  .meta({
    id: "HashtagSuggestionsResponse",
    description: "ハッシュタグ候補取得 API のレスポンス",
  });

/**
 * `GET /api/instagram/media` クエリ入力型。
 */
export type InstagramMediaQueryInput = z.input<typeof InstagramMediaQuerySchema>;
/**
 * `GET /api/instagram/media` レスポンス型。
 */
export type InstagramMediaResponse = z.output<typeof InstagramMediaResponseSchema>;
/**
 * `GET /api/instagram/hashtags` クエリ入力型。
 */
export type InstagramHashtagsQueryInput = z.input<typeof InstagramHashtagsQuerySchema>;
/**
 * `GET /api/instagram/hashtags` レスポンス型。
 */
export type InstagramHashtagsResponse = z.output<typeof InstagramHashtagsResponseSchema>;

/**
 * クエリパラメータ文字列をトリムし、未指定または空白のみの場合は `undefined` を返す。
 */
function optionalQueryString(raw: string | null): string | undefined {
  if (raw === null) {
    return undefined;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * クエリパラメータを厳格に整数へ変換する。未指定・空文字は `undefined`、非整数文字列は `ApiValidationError` を送出する。
 */
function parseStrictIntegerQueryParam(
  raw: string | null,
  errorMessage: string,
): number | undefined {
  if (raw === null || raw === "") {
    return undefined;
  }
  const trimmed = raw.trim();
  if (!STRICT_INTEGER_PATTERN.test(trimmed)) {
    throw new ApiValidationError(errorMessage);
  }
  return Number(trimmed);
}

/**
 * `GET /api/instagram/media` の URLSearchParams を厳格に検証・正規化して `FeedFilter` を返す。
 */
export function parseInstagramMediaQuery(searchParams: URLSearchParams): FeedFilter {
  const maxCountError = `maxCount は 1 以上 ${MAX_MEDIA_MAX_COUNT} 以下の整数で指定してください`;
  const rawInput = {
    hashtag: optionalQueryString(searchParams.get("hashtag")),
    startDate: optionalQueryString(searchParams.get("startDate")),
    endDate: optionalQueryString(searchParams.get("endDate")),
    maxCount: parseStrictIntegerQueryParam(searchParams.get("maxCount"), maxCountError),
    sortOrder: optionalQueryString(searchParams.get("sortOrder")),
  };

  const parsed = InstagramMediaQuerySchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ApiValidationError(
      parsed.error.issues[0]?.message ?? "フィード取得クエリパラメータが不正です",
    );
  }

  return {
    hashtag: parsed.data.hashtag,
    startDate: parsed.data.startDate,
    endDate: parsed.data.endDate,
    maxCount: parsed.data.maxCount,
    ...(parsed.data.sortOrder ? { sortOrder: parsed.data.sortOrder } : {}),
  };
}

/**
 * `GET /api/instagram/hashtags` の URLSearchParams を厳格に検証・正規化する。
 */
export function parseInstagramHashtagsQuery(searchParams: URLSearchParams): { limit: number } {
  const limitError = `limit は 1 以上 ${MAX_HASHTAG_LIMIT} 以下の整数で指定してください`;
  const rawInput = {
    limit: parseStrictIntegerQueryParam(searchParams.get("limit"), limitError),
  };

  const parsed = InstagramHashtagsQuerySchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ApiValidationError(parsed.error.issues[0]?.message ?? limitError);
  }

  return parsed.data;
}

/**
 * クライアント UI（`FeedFilterStep` / `useFeedFilter`）とサーバー双方で共有する絞り込み条件検証ヘルパー。
 * 有効な場合は `null`、不正な場合は利用者向けエラーメッセージを返す。
 */
export function validateFeedFilter(filter: {
  hashtag?: string;
  startDate?: string;
  endDate?: string;
  maxCount?: number;
  sortOrder?: string;
}): string | null {
  const result = InstagramMediaQuerySchema.safeParse({
    hashtag: filter.hashtag?.trim() || undefined,
    startDate: filter.startDate?.trim() || undefined,
    endDate: filter.endDate?.trim() || undefined,
    maxCount: filter.maxCount,
    sortOrder: filter.sortOrder,
  });

  if (result.success) {
    return null;
  }
  return result.error.issues[0]?.message ?? "絞り込み条件が不正です";
}
