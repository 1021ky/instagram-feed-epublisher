/**
 * @file EPUB の初期設定・デモ設定・ユーザー名補完、および生成 API 向けリクエストペイロードとダウンロードファイル名を組み立てる。
 */
import type { EpubRequestBody } from "@/lib/client/epub";
import type { FeedFilter } from "@/lib/client/instagram";
import { DEFAULT_CHAPTER_TITLE_TEMPLATE } from "@/lib/epub";
import { detectBrowserTimeZone } from "@/lib/format";
import type { EpubCustomSettings, ExportProgress, FeedPostItem } from "@/types/ui";

/** ユーザー名未設定時に使用する書籍タイトルの既定値 */
export const DEFAULT_BOOK_TITLE = "私のInstagramフィード";

/** EPUB エクスポート進捗状態の初期値 */
export const INITIAL_EXPORT_PROGRESS: ExportProgress = {
  status: "idle",
  progress: 0,
  message: "",
};

/**
 * EPUB 生成リクエストのペイロード組み立てに必要な入力パラメータ。
 */
export interface BuildEpubExportPayloadInput {
  /** 正規化済みのフィード絞り込み条件 */
  filter: FeedFilter;
  /** ユーザーが入力した装丁・メタデータ設定 */
  settings: EpubCustomSettings;
  /** EPUB 収録対象として選択されている投稿一覧 */
  selectedPosts: FeedPostItem[];
  /** 日付変換に使用する IANA タイムゾーン（未指定時はブラウザ環境から自動取得） */
  timeZone?: string;
}

/**
 * 初期状態の EPUB 装丁設定を生成する。
 */
export function createInitialEpubSettings(): EpubCustomSettings {
  return {
    title: DEFAULT_BOOK_TITLE,
    subtitle: "",
    author: "",
    coverTheme: "navy",
    coverMode: "theme",
    sortOrder: "asc",
    chapterTitleTemplate: DEFAULT_CHAPTER_TITLE_TEMPLATE,
    contact: "",
    instagramUrl: "",
    preface: "",
    afterword: "",
    authorIntroduction: "",
  };
}

/**
 * デモ体験モード開始時に適用する EPUB 装丁設定を生成する。
 */
export function createDemoEpubSettings(demoUsername: string): EpubCustomSettings {
  return {
    title: "100日チャレンジの記録",
    subtitle: "100日チャレンジの振り返り",
    author: `@${demoUsername}`,
    contact: "",
    instagramUrl: `https://www.instagram.com/${demoUsername}/`,
    coverTheme: "navy",
    coverMode: "theme",
    sortOrder: "asc",
    chapterTitleTemplate: DEFAULT_CHAPTER_TITLE_TEMPLATE,
    preface: "",
    afterword: "",
    authorIntroduction: "",
  };
}

/**
 * ユーザー名に応じた推奨書籍タイトルを解決する。
 */
export function resolveRecommendedBookTitle(username: string): string {
  return username ? `@${username}の投稿記録` : DEFAULT_BOOK_TITLE;
}

/**
 * 取得したユーザー名を未入力の著者名・Instagram URL および既定タイトルへ補完する。
 * 変更がない場合は不要な再描画を避けるため元のオブジェクト参照をそのまま返す。
 */
export function applyUsernameDefaultsToSettings(
  current: EpubCustomSettings,
  username: string,
): EpubCustomSettings {
  const recommendedTitle = resolveRecommendedBookTitle(username);
  const nextAuthor = current.author || (username ? `@${username}` : "");
  const nextInstagramUrl =
    current.instagramUrl || (username ? `https://instagram.com/${username}` : "");
  const nextTitle = current.title === DEFAULT_BOOK_TITLE ? recommendedTitle : current.title;

  if (
    nextAuthor === current.author &&
    nextInstagramUrl === current.instagramUrl &&
    nextTitle === current.title
  ) {
    return current;
  }

  return {
    ...current,
    title: nextTitle,
    author: nextAuthor,
    instagramUrl: nextInstagramUrl,
  };
}

/**
 * 動作モードに応じた EPUB ダウンロードファイル名を返す。
 */
export function resolveExportFilename(isDemoMode: boolean): string {
  return isDemoMode ? "instagram-feed-demo.epub" : "instagram-feed.epub";
}

/**
 * 空白のみの文字列を省略対象（`undefined`）へ正規化する。
 */
function optionalNonBlank(value?: string): string | undefined {
  return value && value.trim().length > 0 ? value : undefined;
}

/**
 * 選択済み投稿と装丁設定から EPUB 生成 API 用のリクエストペイロードを組み立てる。
 */
export function buildEpubExportPayload({
  filter,
  settings,
  selectedPosts,
  timeZone,
}: BuildEpubExportPayloadInput): EpubRequestBody {
  const selectedCarouselChildren: Record<string, string[]> = {};
  for (const post of selectedPosts) {
    if (post.selectedChildIds !== undefined) {
      selectedCarouselChildren[post.id] = post.selectedChildIds;
    }
  }
  const hasCarouselSelections = Object.keys(selectedCarouselChildren).length > 0;
  const preface = optionalNonBlank(settings.preface);
  const afterword = optionalNonBlank(settings.afterword);
  const authorIntroduction = optionalNonBlank(settings.authorIntroduction);
  const coverImageDataUrl =
    settings.coverMode === "custom" ? optionalNonBlank(settings.coverImageDataUrl) : undefined;

  return {
    filter,
    metadata: {
      title: settings.title.trim(),
      subtitle: settings.subtitle,
      author: settings.author,
      contact: settings.contact ?? "",
      instagramUrl: settings.instagramUrl ?? "",
      coverTheme: settings.coverTheme,
      ...(preface ? { preface } : {}),
      ...(afterword ? { afterword } : {}),
      ...(authorIntroduction ? { authorIntroduction } : {}),
    },
    coverTheme: settings.coverTheme,
    ...(coverImageDataUrl ? { coverImageDataUrl } : {}),
    sortOrder: settings.sortOrder,
    chapterTitleTemplate: settings.chapterTitleTemplate.trim(),
    timeZone: timeZone ?? detectBrowserTimeZone(),
    selectedMediaIds: selectedPosts.map((post) => post.id),
    ...(hasCarouselSelections ? { selectedCarouselChildren } : {}),
  };
}
