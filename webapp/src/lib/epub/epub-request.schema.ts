/**
 * @file EPUB生成API向け Zod v4 スキーマ定義および入力正規化パーサー。
 */
import { z } from "zod";
import {
  CHAPTER_TITLE_TEMPLATE_MAX_LENGTH,
  DEFAULT_CHAPTER_TITLE_TEMPLATE,
} from "@/lib/epub/chapter-title";
import { COVER_THEMES, DEFAULT_COVER_THEME_ID } from "@/lib/epub/themes";
import type { CoverThemeId, EpubMetadata, EpubSortOrder } from "@/lib/epub/types";
import { DEFAULT_TIME_ZONE, isValidTimeZone } from "@/lib/format/date";
import { ApiValidationError } from "@/lib/http/errors";
import {
  InstagramMediaItemSchema,
  IsoDateStringSchema,
  MAX_MEDIA_MAX_COUNT,
  SortOrderSchema as EpubSortOrderSchema,
} from "@/lib/instagram/instagram-api.schema";
import type { FeedFilter, InstagramMedia } from "@/lib/instagram/types";

export { EpubSortOrderSchema };

/**
 * 文字列内に制御文字（ASCII 0x00〜0x1F および 0x7F）が含まれているかを判定する。
 */
function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

const coverThemeIds = COVER_THEMES.map((theme) => theme.id) as [CoverThemeId, ...CoverThemeId[]];

/**
 * EPUB生成リクエストの入力検証・制約違反を表す境界エラー。
 */
export class EpubRequestValidationError extends ApiValidationError {
  /**
   * EPUB リクエスト検証エラーのメッセージを指定してインスタンスを生成する。
   */
  constructor(message: string) {
    super(message);
    this.name = "EpubRequestValidationError";
  }
}

/**
 * 表紙カラーテーマIDの Zod スキーマ。
 */
export const CoverThemeIdSchema = z
  .enum(coverThemeIds, {
    error: "coverTheme の値が不正です",
  })
  .meta({
    id: "CoverThemeId",
    description: "EPUB表紙のカラーテーマ識別子",
    example: DEFAULT_COVER_THEME_ID,
  });

const EPUB_MAX_COUNT_ERROR = `filter.maxCount は 1 以上 ${MAX_MEDIA_MAX_COUNT} 以下の整数で指定してください`;
const SELECTED_MEDIA_IDS_ERROR = "selectedMediaIds は文字列配列で指定してください";
const EXCLUDED_MEDIA_IDS_ERROR = "excludedMediaIds は文字列配列で指定してください";

/**
 * EPUB リクエスト内の日付文字列（未指定・空文字は未設定扱い、非空時は YYYY-MM-DD の実在暦日）を検証するスキーマ。
 */
const OptionalEpubDateStringSchema = z
  .string()
  .refine((value) => value === "" || IsoDateStringSchema.safeParse(value).success, {
    message: "日付は YYYY-MM-DD 形式の有効な日付で指定してください",
  })
  .optional();

/**
 * フィード絞り込み条件の Zod スキーマ。
 */
export const EpubFilterSchema = z
  .object({
    hashtag: z.string().optional().meta({
      description: "絞り込み対象のハッシュタグ（先頭 # 任意）",
      example: "100日チャレンジ",
    }),
    startDate: OptionalEpubDateStringSchema.meta({
      description: "取得開始日（YYYY-MM-DD）",
      example: "2026-09-01",
    }),
    endDate: OptionalEpubDateStringSchema.meta({
      description: "取得終了日（YYYY-MM-DD）",
      example: "2026-10-20",
    }),
    maxCount: z
      .int({ error: EPUB_MAX_COUNT_ERROR })
      .min(1, EPUB_MAX_COUNT_ERROR)
      .max(MAX_MEDIA_MAX_COUNT, EPUB_MAX_COUNT_ERROR)
      .meta({
        description: `収録する最大投稿件数（1〜${MAX_MEDIA_MAX_COUNT}の整数）`,
        example: 200,
      }),
    sortOrder: EpubSortOrderSchema.optional(),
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
    id: "EpubFeedFilter",
    description: "EPUB生成時のフィード絞り込み条件",
  });

/**
 * 書籍タイトル単体の必須バリデーションスキーマ（UI と API で共有）。
 */
export const EpubTitleSchema = z
  .string({ error: "metadata.title は必須の文字列です" })
  .trim()
  .min(1, "書籍タイトルを入力してください")
  .meta({
    description: "EPUB書籍のタイトル（空文字・空白のみ不可）",
    example: "@exampleの投稿記録",
  });

/**
 * 各ページの章タイトルテンプレートのバリデーションスキーマ（UI と API で共有）。
 */
export const ChapterTitleTemplateSchema = z
  .string({ error: "chapterTitleTemplate は文字列で指定してください" })
  .trim()
  .min(1, "ページタイトルを入力してください")
  .max(
    CHAPTER_TITLE_TEMPLATE_MAX_LENGTH,
    `ページタイトルは${CHAPTER_TITLE_TEMPLATE_MAX_LENGTH}文字以内で入力してください`,
  )
  .refine((value) => !hasControlCharacter(value), {
    error: "ページタイトルに改行や制御文字は使用できません",
  })
  .meta({
    id: "ChapterTitleTemplate",
    description:
      "EPUB各ページの章タイトルテンプレート（1〜50文字、{N}で掲載順・{YYYY/MM/DD}で投稿年月日を展開）",
    example: DEFAULT_CHAPTER_TITLE_TEMPLATE,
  });

/**
 * 日付変換に利用する IANA タイムゾーン識別子の Zod スキーマ。
 */
export const TimeZoneSchema = z
  .string({ error: "timeZone は文字列で指定してください" })
  .trim()
  .refine((value) => isValidTimeZone(value), {
    error: "timeZone の値が不正です",
  })
  .meta({
    id: "IanaTimeZone",
    description: "投稿年月日({YYYY/MM/DD})の変換に用いるIANAタイムゾーン識別子（未指定時はUTC）",
    example: "Asia/Tokyo",
  });

/**
 * EPUBメタデータの Zod スキーマ。
 */
export const EpubMetadataSchema = z
  .object({
    title: EpubTitleSchema,
    subtitle: z.string().optional().meta({
      description: "書籍のサブタイトル（任意）",
      example: "100日チャレンジの振り返り",
    }),
    author: z
      .string({ error: "metadata.author は文字列で指定してください" })
      .optional()
      .default("")
      .meta({
        description: "著者名（任意）",
        example: "@example",
      }),
    contact: z
      .string({ error: "metadata.contact は文字列で指定してください" })
      .optional()
      .default("")
      .meta({
        description: "連絡先（任意）",
        example: "contact@example.com",
      }),
    instagramUrl: z
      .string({ error: "metadata.instagramUrl は文字列で指定してください" })
      .optional()
      .default("")
      .meta({
        description: "InstagramプロフィールURL（任意）",
        example: "https://instagram.com/example",
      }),
    language: z.string().optional().meta({
      description: "EPUB言語コード（未指定時は ja）",
      example: "ja",
    }),
    coverTheme: CoverThemeIdSchema.optional(),
  })
  .meta({
    id: "EpubMetadata",
    description: "EPUB書籍のメタデータ設定",
  });

const BaseEpubRequestFields = {
  filter: EpubFilterSchema,
  metadata: EpubMetadataSchema,
  coverTheme: CoverThemeIdSchema.optional(),
  sortOrder: EpubSortOrderSchema.optional(),
  chapterTitleTemplate: ChapterTitleTemplateSchema.optional(),
  timeZone: TimeZoneSchema.optional(),
  selectedCarouselChildren: z.record(z.string(), z.array(z.string())).nullish().meta({
    description: "カルーセル投稿ごとの収録対象子メディアIDマップ",
  }),
};

/**
 * `POST /api/epub` リクエストボディの Zod スキーマ。
 */
export const EpubRequestBodySchema = z
  .object({
    ...BaseEpubRequestFields,
    selectedMediaIds: z
      .array(z.string({ error: SELECTED_MEDIA_IDS_ERROR }), { error: SELECTED_MEDIA_IDS_ERROR })
      .nullish()
      .meta({
        description: "収録対象として明示選択された投稿ID一覧（excludedMediaIds と併用不可）",
      }),
    excludedMediaIds: z
      .array(z.string({ error: EXCLUDED_MEDIA_IDS_ERROR }), { error: EXCLUDED_MEDIA_IDS_ERROR })
      .nullish()
      .meta({
        description: "除外対象として指定された投稿ID一覧（selectedMediaIds と併用不可）",
      }),
  })
  .superRefine((val, ctx) => {
    if (val.selectedMediaIds?.length && val.excludedMediaIds?.length) {
      ctx.addIssue({
        code: "custom",
        message: "selectedMediaIds と excludedMediaIds を同時に指定することはできません",
      });
    }
  })
  .meta({
    id: "EpubRequestBody",
    description: "認証済みユーザーのInstagramフィードからEPUBを生成するリクエスト",
  });

/**
 * `POST /api/epub/demo` リクエストボディの Zod スキーマ。
 */
export const EpubDemoRequestBodySchema = z
  .object({
    ...BaseEpubRequestFields,
    items: z.array(InstagramMediaItemSchema).optional().meta({
      description: "生成対象に選択されたデモ投稿一覧（未指定時は同梱サンプル全件）",
    }),
  })
  .meta({
    id: "EpubDemoRequestBody",
    description: "デモデータセットからEPUBを生成するリクエスト",
  });

/**
 * `POST /api/epub` リクエストボディの入力型。
 */
export type EpubRequestBody = z.input<typeof EpubRequestBodySchema>;

/**
 * `POST /api/epub/demo` リクエストボディの入力型。
 */
export type EpubDemoRequestBody = z.input<typeof EpubDemoRequestBodySchema>;

/**
 * 検証・正規化済みの `POST /api/epub` リクエストデータ型。
 */
export type NormalizedEpubRequest = {
  filter: FeedFilter;
  metadata: EpubMetadata;
  coverTheme: CoverThemeId;
  sortOrder: EpubSortOrder;
  chapterTitleTemplate: string;
  timeZone: string;
  selectedMediaIds?: string[];
  excludedMediaIds?: string[];
  selectedCarouselChildren?: Record<string, string[]>;
};

/**
 * 検証・正規化済みの `POST /api/epub/demo` リクエストデータ型。
 */
export type NormalizedEpubDemoRequest = Omit<
  NormalizedEpubRequest,
  "selectedMediaIds" | "excludedMediaIds"
> & {
  items?: InstagramMedia[];
};

/**
 * クライアント UI とサーバー双方で利用できる書籍タイトル検証ヘルパー。
 * 有効な場合は `null`、不正な場合はエラーメッセージを返します。
 */
export function validateEpubTitle(title: string): string | null {
  const result = EpubTitleSchema.safeParse(title);
  if (result.success) {
    return null;
  }
  return result.error.issues[0]?.message ?? "書籍タイトルを入力してください";
}

/**
 * クライアント UI とサーバー双方で利用できる章タイトルテンプレート検証ヘルパー。
 * 有効な場合は `null`、不正な場合はエラーメッセージを返します。
 */
export function validateChapterTitleTemplate(template: string): string | null {
  const result = ChapterTitleTemplateSchema.safeParse(template);
  if (result.success) {
    return null;
  }
  return result.error.issues[0]?.message ?? "ページタイトルを入力してください";
}

/**
 * 空文字を `undefined` に正規化し、非空文字列のみをそのまま返す。
 */
function optionalNonEmptyString(value?: string): string | undefined {
  return value && value.length > 0 ? value : undefined;
}

/**
 * 文字列配列を重複排除し、空配列または未指定の場合は `undefined` を返す。
 */
function normalizeStringArray(value?: string[] | null): string[] | undefined {
  if (!value || value.length === 0) {
    return undefined;
  }
  const deduplicated = [...new Set(value)];
  return deduplicated.length > 0 ? deduplicated : undefined;
}

/**
 * カルーセル子メディア選択マップの各配列を重複排除し、空マップ時は `undefined` を返す。
 */
function normalizeCarouselSelection(
  value?: Record<string, string[]> | null,
): Record<string, string[]> | undefined {
  if (!value) {
    return undefined;
  }
  const record: Record<string, string[]> = {};
  for (const [key, entry] of Object.entries(value)) {
    record[key] = [...new Set(entry)];
  }
  return Object.keys(record).length > 0 ? record : undefined;
}

/**
 * 通常・デモ EPUB リクエスト共通のフィルター・メタデータ・表紙テーマ・並び順を正規化する。
 */
function normalizeCommonFields(
  parsed: z.output<typeof EpubRequestBodySchema> | z.output<typeof EpubDemoRequestBodySchema>,
) {
  const coverTheme = parsed.coverTheme ?? parsed.metadata.coverTheme ?? DEFAULT_COVER_THEME_ID;
  const sortOrder = parsed.sortOrder ?? parsed.filter.sortOrder ?? "desc";
  const chapterTitleTemplate = parsed.chapterTitleTemplate ?? DEFAULT_CHAPTER_TITLE_TEMPLATE;
  const timeZone = parsed.timeZone ?? DEFAULT_TIME_ZONE;

  return {
    filter: {
      hashtag: optionalNonEmptyString(parsed.filter.hashtag),
      startDate: optionalNonEmptyString(parsed.filter.startDate),
      endDate: optionalNonEmptyString(parsed.filter.endDate),
      maxCount: parsed.filter.maxCount,
    },
    metadata: {
      title: parsed.metadata.title,
      author: parsed.metadata.author,
      contact: parsed.metadata.contact,
      instagramUrl: parsed.metadata.instagramUrl,
      language: optionalNonEmptyString(parsed.metadata.language),
      ...(optionalNonEmptyString(parsed.metadata.subtitle)
        ? { subtitle: optionalNonEmptyString(parsed.metadata.subtitle) }
        : {}),
      coverTheme,
    },
    coverTheme,
    sortOrder,
    chapterTitleTemplate,
    timeZone,
    selectedCarouselChildren: normalizeCarouselSelection(parsed.selectedCarouselChildren),
  };
}

/**
 * Zod バリデーション失敗時の先頭 issue から利用者向けエラーメッセージを抽出する。
 */
function formatZodIssueMessage(error: z.ZodError): string {
  const firstIssue = error.issues[0];
  if (!firstIssue) {
    return "EPUB生成リクエストの形式が不正です";
  }
  // ルートオブジェクト全体が不正な場合は統一メッセージを返す
  if (firstIssue.path.length === 0 && firstIssue.code === "invalid_type") {
    return "EPUB生成リクエストの形式が不正です";
  }
  return firstIssue.message;
}

/**
 * `POST /api/epub` の未知のリクエストボディを検証・正規化します。
 */
export function parseEpubRequestPayload(raw: unknown): NormalizedEpubRequest {
  const parsed = EpubRequestBodySchema.safeParse(raw);
  if (!parsed.success) {
    throw new EpubRequestValidationError(formatZodIssueMessage(parsed.error));
  }

  const common = normalizeCommonFields(parsed.data);
  return {
    ...common,
    selectedMediaIds: normalizeStringArray(parsed.data.selectedMediaIds),
    excludedMediaIds: normalizeStringArray(parsed.data.excludedMediaIds),
  };
}

/**
 * `POST /api/epub/demo` の未知のリクエストボディを検証・正規化します。
 */
export function parseEpubDemoRequestPayload(raw: unknown): NormalizedEpubDemoRequest {
  const parsed = EpubDemoRequestBodySchema.safeParse(raw);
  if (!parsed.success) {
    throw new EpubRequestValidationError(formatZodIssueMessage(parsed.error));
  }

  const common = normalizeCommonFields(parsed.data);
  return {
    ...common,
    items: parsed.data.items,
  };
}
