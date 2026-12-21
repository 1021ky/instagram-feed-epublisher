/**
 * @file EPUB生成API向け Zod v4 スキーマ定義および入力正規化パーサー。
 */
import { z } from "zod";
import { DEFAULT_TIME_ZONE, isValidTimeZone } from "@/lib/format";
import { ApiValidationError } from "@/lib/http";
import {
  type FeedFilter,
  IsoDateStringSchema,
  MAX_MEDIA_MAX_COUNT,
  SortOrderSchema as EpubSortOrderSchema,
} from "@/lib/instagram";
import { CHAPTER_TITLE_TEMPLATE_MAX_LENGTH, DEFAULT_CHAPTER_TITLE_TEMPLATE } from "./chapter-title";
import { COVER_THEMES, DEFAULT_COVER_THEME_ID } from "./themes";
import type { CoverThemeId, EpubMetadata, EpubSortOrder } from "./types";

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
    examples: [DEFAULT_COVER_THEME_ID],
  });

const EPUB_MAX_COUNT_ERROR = `filter.maxCount は 1 以上 ${MAX_MEDIA_MAX_COUNT} 以下の整数で指定してください`;
const SELECTED_MEDIA_IDS_ERROR = "selectedMediaIds は文字列配列で指定してください";
const EXCLUDED_MEDIA_IDS_ERROR = "excludedMediaIds は文字列配列で指定してください";

/** まえがき・あとがき・著者紹介文の最大書記素文字数 */
export const EDITORIAL_TEXT_MAX_LENGTH = 400;

/** カスタム表紙画像の最大ファイルサイズ（5MB） */
export const COVER_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

/** カスタム表紙 Data URL の許可形式パターン（JPEG / PNG / WebP の Base64 のみ） */
const COVER_IMAGE_DATA_URL_PATTERN =
  /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

/** 書記素クラスタ単位の文字数カウントに用いるセグメンタ */
const editorialGraphemeSegmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });

/**
 * 改行を `\n` へ正規化したうえで、書記素クラスタ単位の文字数（全角・半角・絵文字・改行すべて1文字）を算出する。
 */
export function countEditorialGraphemes(text: string): number {
  const normalized = text.replace(/\r\n?/g, "\n");
  let count = 0;
  for (const _segment of editorialGraphemeSegmenter.segment(normalized)) {
    count += 1;
  }
  return count;
}

/**
 * Base64 Data URL のデコード後バイト数を概算する（パディング `=` を考慮）。
 */
function estimateBase64ByteLength(base64Body: string): number {
  const paddingLength = base64Body.endsWith("==") ? 2 : base64Body.endsWith("=") ? 1 : 0;
  return Math.floor((base64Body.length * 3) / 4) - paddingLength;
}

/**
 * 任意の前付け・後付けテキスト（まえがき・あとがき・著者紹介文）用 Zod スキーマを生成する。
 */
function createEditorialTextSchema(label: string, description: string) {
  return z
    .string({ error: `${label}は文字列で指定してください` })
    .transform((value) => value.replace(/\r\n?/g, "\n"))
    .refine((value) => countEditorialGraphemes(value) <= EDITORIAL_TEXT_MAX_LENGTH, {
      error: `${label}は${EDITORIAL_TEXT_MAX_LENGTH}文字以内で入力してください`,
    })
    .optional()
    .meta({
      description,
    });
}

/** まえがき本文の Zod スキーマ（UI と API で共有） */
export const PrefaceTextSchema = createEditorialTextSchema(
  "まえがき",
  `まえがき本文（任意・最大${EDITORIAL_TEXT_MAX_LENGTH}文字）`,
);

/** あとがき本文の Zod スキーマ（UI と API で共有） */
export const AfterwordTextSchema = createEditorialTextSchema(
  "あとがき",
  `あとがき本文（任意・最大${EDITORIAL_TEXT_MAX_LENGTH}文字）`,
);

/** 著者紹介文の Zod スキーマ（UI と API で共有） */
export const AuthorIntroductionTextSchema = createEditorialTextSchema(
  "著者紹介文",
  `著者紹介文（任意・最大${EDITORIAL_TEXT_MAX_LENGTH}文字。入力時のみ著者紹介ページを生成）`,
);

/**
 * カスタム表紙画像 Base64 Data URL の Zod スキーマ（形式および 5MB 上限を検証）。
 */
export const CoverImageDataUrlSchema = z
  .string({ error: "coverImageDataUrl は文字列で指定してください" })
  .refine((value) => COVER_IMAGE_DATA_URL_PATTERN.test(value), {
    error: "画像フォーマットはJPEG・PNG・WebPにしてください。",
  })
  .refine(
    (value) => {
      const match = COVER_IMAGE_DATA_URL_PATTERN.exec(value);
      if (!match?.[1]) {
        return false;
      }
      return estimateBase64ByteLength(match[1]) <= COVER_IMAGE_MAX_BYTES;
    },
    {
      error: "画像サイズは5MB以下にしてください。",
    },
  )
  .meta({
    id: "CoverImageDataUrl",
    description:
      "カスタム表紙画像のBase64 Data URL（JPEG/PNG/WebP・5MB以下・1:1.6比率・1400×2240〜3200×5120px）",
  });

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
    hashtag: z
      .string()
      .optional()
      .meta({
        description: "絞り込み対象のハッシュタグ（先頭 # 任意）",
        examples: ["100日チャレンジ"],
      }),
    startDate: OptionalEpubDateStringSchema.meta({
      description: "取得開始日（YYYY-MM-DD）",
      examples: ["2026-09-01"],
    }),
    endDate: OptionalEpubDateStringSchema.meta({
      description: "取得終了日（YYYY-MM-DD）",
      examples: ["2026-10-20"],
    }),
    maxCount: z
      .int({ error: EPUB_MAX_COUNT_ERROR })
      .min(1, EPUB_MAX_COUNT_ERROR)
      .max(MAX_MEDIA_MAX_COUNT, EPUB_MAX_COUNT_ERROR)
      .meta({
        description: `収録する最大投稿件数（1〜${MAX_MEDIA_MAX_COUNT}の整数）`,
        examples: [200],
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
    examples: ["@exampleの投稿記録"],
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
    examples: [DEFAULT_CHAPTER_TITLE_TEMPLATE],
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
    examples: ["Asia/Tokyo"],
  });

/**
 * EPUBメタデータの Zod スキーマ。
 */
export const EpubMetadataSchema = z
  .object({
    title: EpubTitleSchema,
    subtitle: z
      .string()
      .optional()
      .meta({
        description: "書籍のサブタイトル（任意）",
        examples: ["100日チャレンジの振り返り"],
      }),
    author: z
      .string({ error: "metadata.author は文字列で指定してください" })
      .optional()
      .default("")
      .meta({
        description: "著者名（任意）",
        examples: ["@example"],
      }),
    contact: z
      .string({ error: "metadata.contact は文字列で指定してください" })
      .optional()
      .default("")
      .meta({
        description: "連絡先（任意）",
        examples: ["contact@example.com"],
      }),
    instagramUrl: z
      .string({ error: "metadata.instagramUrl は文字列で指定してください" })
      .optional()
      .default("")
      .meta({
        description: "InstagramプロフィールURL（任意）",
        examples: ["https://instagram.com/example"],
      }),
    language: z
      .string()
      .optional()
      .meta({
        description: "EPUB言語コード（未指定時は ja）",
        examples: ["ja"],
      }),
    coverTheme: CoverThemeIdSchema.optional(),
    preface: PrefaceTextSchema,
    afterword: AfterwordTextSchema,
    authorIntroduction: AuthorIntroductionTextSchema,
  })
  .meta({
    id: "EpubMetadata",
    description: "EPUB書籍のメタデータ設定",
  });

/**
 * `POST /api/epub` および `POST /api/epub/demo` 共通のリクエストボディ Zod スキーマ。
 */
export const EpubRequestBodySchema = z
  .object({
    filter: EpubFilterSchema,
    metadata: EpubMetadataSchema,
    coverTheme: CoverThemeIdSchema.optional(),
    coverImageDataUrl: CoverImageDataUrlSchema.optional(),
    sortOrder: EpubSortOrderSchema.optional(),
    chapterTitleTemplate: ChapterTitleTemplateSchema.optional(),
    timeZone: TimeZoneSchema.optional(),
    selectedCarouselChildren: z.record(z.string(), z.array(z.string())).nullish().meta({
      description: "カルーセル投稿ごとの収録対象子メディアIDマップ",
    }),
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
    description: "InstagramフィードまたはデモデータセットからEPUBを生成する共通リクエスト",
  });

/**
 * `POST /api/epub` および `POST /api/epub/demo` 共通のリクエストボディ入力型。
 */
export type EpubRequestBody = z.input<typeof EpubRequestBodySchema>;

/**
 * 検証・正規化済みの EPUB 生成リクエストデータ型（通常・デモ共通）。
 */
export type NormalizedEpubRequest = {
  filter: FeedFilter;
  metadata: EpubMetadata;
  coverTheme: CoverThemeId;
  coverImageDataUrl?: string;
  sortOrder: EpubSortOrder;
  chapterTitleTemplate: string;
  timeZone: string;
  selectedMediaIds?: string[];
  excludedMediaIds?: string[];
  selectedCarouselChildren?: Record<string, string[]>;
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
 * クライアント UI とサーバー双方で利用できる任意テキスト（まえがき・あとがき・著者紹介文）検証ヘルパー。
 * 有効な場合は `null`、上限超過時はエラーメッセージを返します。
 */
export function validateEditorialText(value: string, label: string): string | null {
  const normalized = value.replace(/\r\n?/g, "\n");
  if (countEditorialGraphemes(normalized) <= EDITORIAL_TEXT_MAX_LENGTH) {
    return null;
  }
  return `${label}は${EDITORIAL_TEXT_MAX_LENGTH}文字以内で入力してください`;
}

/**
 * 空文字を `undefined` に正規化し、非空文字列のみをそのまま返す。
 */
function optionalNonEmptyString(value?: string): string | undefined {
  return value && value.length > 0 ? value : undefined;
}

/**
 * 空白のみの文字列を `undefined` に正規化し、1 文字以上含まれる文字列のみを返す。
 */
function optionalNonBlankString(value?: string): string | undefined {
  return value && value.trim().length > 0 ? value : undefined;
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
 * `POST /api/epub` および `POST /api/epub/demo` の未知のリクエストボディを検証・正規化します。
 */
export function parseEpubRequestPayload(raw: unknown): NormalizedEpubRequest {
  const parsed = EpubRequestBodySchema.safeParse(raw);
  if (!parsed.success) {
    throw new EpubRequestValidationError(formatZodIssueMessage(parsed.error));
  }

  const data = parsed.data;
  const coverTheme = data.coverTheme ?? data.metadata.coverTheme ?? DEFAULT_COVER_THEME_ID;
  const sortOrder = data.sortOrder ?? data.filter.sortOrder ?? "desc";
  const chapterTitleTemplate = data.chapterTitleTemplate ?? DEFAULT_CHAPTER_TITLE_TEMPLATE;
  const timeZone = data.timeZone ?? DEFAULT_TIME_ZONE;
  const subtitle = optionalNonEmptyString(data.metadata.subtitle);
  const preface = optionalNonBlankString(data.metadata.preface);
  const afterword = optionalNonBlankString(data.metadata.afterword);
  const authorIntroduction = optionalNonBlankString(data.metadata.authorIntroduction);

  return {
    filter: {
      hashtag: optionalNonEmptyString(data.filter.hashtag),
      startDate: optionalNonEmptyString(data.filter.startDate),
      endDate: optionalNonEmptyString(data.filter.endDate),
      maxCount: data.filter.maxCount,
    },
    metadata: {
      title: data.metadata.title,
      author: data.metadata.author,
      contact: data.metadata.contact,
      instagramUrl: data.metadata.instagramUrl,
      language: optionalNonEmptyString(data.metadata.language),
      ...(subtitle ? { subtitle } : {}),
      ...(preface ? { preface } : {}),
      ...(afterword ? { afterword } : {}),
      ...(authorIntroduction ? { authorIntroduction } : {}),
      coverTheme,
    },
    coverTheme,
    ...(data.coverImageDataUrl ? { coverImageDataUrl: data.coverImageDataUrl } : {}),
    sortOrder,
    chapterTitleTemplate,
    timeZone,
    selectedMediaIds: normalizeStringArray(data.selectedMediaIds),
    excludedMediaIds: normalizeStringArray(data.excludedMediaIds),
    selectedCarouselChildren: normalizeCarouselSelection(data.selectedCarouselChildren),
  };
}
