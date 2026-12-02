/**
 * @file EPUB 各ページの章タイトルテンプレート定数、プレースホルダー展開、収録順採番ロジックを提供する。
 */
import { formatDateYYYYMMDD } from "@/lib/format/date";
import { resolveMediaImagesForEpub } from "@/lib/instagram/media-resolver";
import type { InstagramMedia } from "@/lib/instagram/types";

/** ページタイトルテンプレートの既定値 */
export const DEFAULT_CHAPTER_TITLE_TEMPLATE = "Post {N}: {YYYY/MM/DD}";

/** ページタイトルテンプレートの最大文字数 */
export const CHAPTER_TITLE_TEMPLATE_MAX_LENGTH = 50;

/**
 * ページタイトルのワンタップ挿入ボタン用プレースホルダー定義。
 */
export interface ChapterTitlePlaceholderSpec {
  /** 入力欄へ挿入されるトークン文字列 */
  token: "{N}" | "{YYYY/MM/DD}";
  /** 画面上の挿入ボタンに表示する日本語ラベル */
  label: string;
  /** プレースホルダーの役割を説明する短い注釈 */
  description: string;
}

/** サポートするページタイトル用プレースホルダー一覧 */
export const CHAPTER_TITLE_PLACEHOLDERS: readonly ChapterTitlePlaceholderSpec[] = [
  { token: "{N}", label: "投稿順", description: "EPUB内の掲載順（1, 2, ...）" },
  { token: "{YYYY/MM/DD}", label: "投稿日", description: "投稿年月日（例: 2026/09/01）" },
];

const KNOWN_PLACEHOLDER_PATTERN = /\{N\}|\{YYYY\/MM\/DD\}/g;

/**
 * 章タイトルテンプレート展開時に渡すコンテキスト情報。
 */
export interface ResolveChapterTitleParams {
  /** EPUB 内の掲載順（1始まり） */
  index: number;
  /** 投稿の ISO 8601 タイムスタンプ（UTC 等） */
  timestamp: string;
  /** 日付整形に用いる IANA タイムゾーン（未指定時は UTC） */
  timeZone?: string;
}

/**
 * 採番・解決された投稿ごとの章タイトル情報。
 */
export interface ResolvedChapterTitleEntry {
  /** EPUB 内の掲載順（1始まり） */
  index: number;
  /** プレースホルダー展開後の章タイトル */
  title: string;
}

/**
 * 章タイトル採番マップ構築時の入力オプション。
 */
export interface BuildChapterTitleMapOptions<T> {
  /** ユーザーが指定した章タイトルテンプレート */
  template: string;
  /** 日付整形に用いる IANA タイムゾーン */
  timeZone?: string;
  /** カルーセル投稿の選択済み子メディア ID 一覧を返す取得関数 */
  getSelectedChildIds?: (item: T) => string[] | undefined;
}

/**
 * テンプレート文字列に有効なプレースホルダー（`{N}` または `{YYYY/MM/DD}`）が含まれるか判定します。
 */
export function hasChapterTitlePlaceholder(template: string): boolean {
  return /\{N\}|\{YYYY\/MM\/DD\}/.test(template);
}

/**
 * テンプレート内の既知プレースホルダーを 1 パスで安全に置換し、解決済み章タイトルを返します。
 * 定義外の `{foo}` や `$` 記号は解釈せず、そのままリテラル文字列として出力します。
 */
export function resolveChapterTitle(
  template: string,
  { index, timestamp, timeZone }: ResolveChapterTitleParams,
): string {
  const formattedDate = formatDateYYYYMMDD(timestamp, timeZone);

  return template.replace(KNOWN_PLACEHOLDER_PATTERN, (matched) => {
    switch (matched) {
      case "{N}":
        return String(index);
      case "{YYYY/MM/DD}":
        return formattedDate;
      default:
        return matched;
    }
  });
}

/**
 * 投稿が EPUB の章として収録可能か（カルーセル子画像 0 枚選択によるスキップ対象でないか）を判定します。
 */
export function isRenderablePostForEpub(
  item: Pick<InstagramMedia, "id" | "media_type" | "media_url" | "thumbnail_url" | "children">,
  selectedChildIds?: string[],
): boolean {
  if (item.media_type !== "CAROUSEL_ALBUM") {
    return true;
  }

  const resolvedImages = resolveMediaImagesForEpub(item, selectedChildIds);
  if (
    resolvedImages.length === 0 &&
    selectedChildIds !== undefined &&
    selectedChildIds.length === 0
  ) {
    return false;
  }
  return true;
}

/**
 * 並び替え・選択済みの投稿一覧から、EPUB 掲載順（1始まり）に基づく投稿 ID ごとの章タイトルマップを生成します。
 * カルーセル子画像が 0 枚選択された投稿は採番対象から除外し、後続投稿の番号を詰めます。
 */
export function buildChapterTitleMap<
  T extends Pick<
    InstagramMedia,
    "id" | "media_type" | "media_url" | "thumbnail_url" | "children" | "timestamp"
  >,
>(
  items: readonly T[],
  options: BuildChapterTitleMapOptions<T>,
): Map<string, ResolvedChapterTitleEntry> {
  const result = new Map<string, ResolvedChapterTitleEntry>();
  let chapterIndex = 0;

  for (const item of items) {
    const selectedChildIds = options.getSelectedChildIds?.(item);
    if (!isRenderablePostForEpub(item, selectedChildIds)) {
      continue;
    }

    chapterIndex += 1;
    result.set(item.id, {
      index: chapterIndex,
      title: resolveChapterTitle(options.template, {
        index: chapterIndex,
        timestamp: item.timestamp,
        timeZone: options.timeZone,
      }),
    });
  }

  return result;
}
