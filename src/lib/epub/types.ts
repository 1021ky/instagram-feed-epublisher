/**
 * @file EPUB生成向けの型定義。
 */
import type { InstagramMedia } from "@/lib/instagram";
import type { CoverThemeId, EpubSortOrder } from "@/types/ui";

export type { CoverThemeId, EpubSortOrder };

/**
 * ユーザーが指定するEPUBメタデータ。
 */
export type EpubMetadata = {
  title: string;
  author: string;
  contact: string;
  instagramUrl: string;
  language?: string;
  subtitle?: string;
  coverTheme?: CoverThemeId;
  preface?: string;
  afterword?: string;
  authorIntroduction?: string;
};

/**
 * 生成用に整形したEPUBページ（章または見開き構成ページ）データ。
 */
export type EpubChapter = {
  title: string;
  data: string;
  filename: string;
  /** 目次（toc.xhtml / toc.ncx）へ掲載しない補助ページかどうか */
  excludeFromToc?: boolean;
  /** スパイン itemref の properties 属性（例: `page-spread-left`） */
  properties?: string;
};

/**
 * EPUB組み立て（ビルド）に必要なすべての材料が揃った状態。
 */
export type EpubBuildMaterials = {
  metadata: EpubMetadata;
  chapters: EpubChapter[];
  coverPath: string;
  cssContent: string;
  /** EPUB へ埋め込む TTF フォントファイルのパス一覧 */
  fontPaths?: string[];
};

/**
 * EPUB生成時の入力データ。
 */
export type EpubInput = {
  metadata: EpubMetadata;
  items: InstagramMedia[];
  coverTheme?: CoverThemeId;
  coverImageDataUrl?: string;
  sortOrder?: EpubSortOrder;
  chapterTitleTemplate?: string;
  timeZone?: string;
  selectedMediaIds?: string[];
  selectedCarouselChildren?: Record<string, string[]>;
};
