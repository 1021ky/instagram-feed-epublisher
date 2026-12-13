/**
 * @file 揃った材料（EpubBuildMaterials）からパッチ適用済み html-to-epub を用いて 3 ストア準拠の固定レイアウト EPUB 3 を組み立てるビルダー。
 */
import { defaultAllowedAttributes, EPub } from "@lesjoursfr/html-to-epub";
import { existsSync } from "node:fs";
import path from "node:path";
import { getLogger } from "@/lib/logger";
import type { EpubBuildMaterials } from "../types";
import {
  FIXED_LAYOUT_PAGE_PROGRESSION_DIRECTION,
  FIXED_LAYOUT_RENDITION,
  PAGE_VIEWPORT,
} from "./page-layout";
import { getLayoutTemplatesDir } from "./template-renderer";

const logger = getLogger("epub.builder");

/**
 * html-to-epub 既定の許可属性一覧は width / height を含まず <img> から自動除去するため、
 * 電子書籍リーダーの事前レイアウト計算に必要な width / height を明示許可する。
 */
const EPUB_ALLOWED_ATTRIBUTES = [...defaultAllowedAttributes, "width", "height"];

/** EPUB 目次ページの見出しおよびナビゲーションラベル */
export const EPUB_TOC_TITLE = "目次";

/**
 * html-to-epub のテンプレートディレクトリを解決します。
 * 実行ディレクトリ（リポジトリルート・standalone 配下）ごとの候補を順に探索し、
 * 見つからない場合は先頭の候補を返します。
 */
function getLibraryTemplatesDir(): string {
  const candidates = [
    path.resolve(process.cwd(), "node_modules", "@lesjoursfr", "html-to-epub", "templates"),
    path.resolve(process.cwd(), "templates"),
  ];
  for (const candidate of candidates) {
    if (existsSync(/*turbopackIgnore: true*/ candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

/**
 * 準備済みの材料（メタデータ・ページ群・表紙・CSS・埋め込みフォント）から固定レイアウト EPUB 3 ファイルを組み立てます。
 */
export async function buildEpub(materials: EpubBuildMaterials, outputDir: string): Promise<string> {
  const outputPath = path.join(outputDir, "instagram-feed.epub");
  const libraryTemplatesDir = getLibraryTemplatesDir();
  const layoutTemplatesDir = getLayoutTemplatesDir();

  const epub = new EPub(
    {
      title: materials.metadata.title,
      description: materials.metadata.subtitle || materials.metadata.title,
      author: materials.metadata.author,
      publisher: materials.metadata.contact,
      cover: materials.coverPath,
      lang: materials.metadata.language ?? "ja",
      tocTitle: EPUB_TOC_TITLE,
      appendChapterTitles: false,
      hideToC: true,
      content: materials.chapters,
      css: materials.cssContent,
      fonts: materials.fontPaths ?? [],
      rendition: FIXED_LAYOUT_RENDITION,
      viewport: PAGE_VIEWPORT,
      pageProgressionDirection: FIXED_LAYOUT_PAGE_PROGRESSION_DIRECTION,
      allowedAttributes: EPUB_ALLOWED_ATTRIBUTES,
      customOpfTemplatePath: path.join(layoutTemplatesDir, "content.opf.ejs"),
      customNcxTocTemplatePath: path.join(layoutTemplatesDir, "toc.ncx.ejs"),
      customHtmlTocTemplatePath: path.join(layoutTemplatesDir, "toc.xhtml.ejs"),
      customHtmlCoverTemplatePath: path.join(libraryTemplatesDir, "epub3", "cover.xhtml.ejs"),
      customHtmlContentTemplatePath: path.join(libraryTemplatesDir, "content.xhtml.ejs"),
      useSelfClosingTags: true,
    },
    outputPath,
  );

  await epub.render();
  logger.info("固定レイアウト EPUB 3 のビルドを完了しました", {
    outputPath,
    pageCount: materials.chapters.length,
    fontCount: materials.fontPaths?.length ?? 0,
    viewport: `${PAGE_VIEWPORT.width}x${PAGE_VIEWPORT.height}`,
    spread: FIXED_LAYOUT_RENDITION.spread,
  });
  return outputPath;
}
