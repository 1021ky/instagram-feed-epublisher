/**
 * @file EPUB ドメインのクライアント・サーバー共用公開 API（スキーマ・バリデータ・章タイトル展開・表紙テーマ・型）。
 */
export {
  type BuildChapterTitleMapOptions,
  buildChapterTitleMap,
  CHAPTER_TITLE_PLACEHOLDERS,
  type ChapterTitlePlaceholderSpec,
  CHAPTER_TITLE_TEMPLATE_MAX_LENGTH,
  DEFAULT_CHAPTER_TITLE_TEMPLATE,
  hasChapterTitlePlaceholder,
  isRenderablePostForEpub,
  resolveChapterTitle,
  type ResolveChapterTitleParams,
  type ResolvedChapterTitleEntry,
} from "./chapter-title";
export {
  AfterwordTextSchema,
  AuthorIntroductionTextSchema,
  ChapterTitleTemplateSchema,
  countEditorialGraphemes,
  COVER_IMAGE_MAX_BYTES,
  CoverImageDataUrlSchema,
  CoverThemeIdSchema,
  EDITORIAL_TEXT_MAX_LENGTH,
  EpubFilterSchema,
  EpubMetadataSchema,
  type EpubRequestBody,
  EpubRequestBodySchema,
  EpubRequestValidationError,
  EpubSortOrderSchema,
  EpubTitleSchema,
  type NormalizedEpubRequest,
  PrefaceTextSchema,
  TimeZoneSchema,
  validateChapterTitleTemplate,
  validateEditorialText,
  validateEpubTitle,
} from "./epub-request.schema";
export {
  COVER_THEME_MAP,
  COVER_THEMES,
  type CoverThemeDefinition,
  DEFAULT_COVER_THEME_ID,
  getCoverTheme,
  resolveCoverTheme,
} from "./themes";
export type { CoverThemeId, EpubChapter, EpubInput, EpubMetadata, EpubSortOrder } from "./types";
