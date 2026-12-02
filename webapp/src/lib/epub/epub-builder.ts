/**
 * @file 揃った材料（EpubBuildMaterials）から html-to-epub を用いて EPUB ファイルを組み立てるビルダー。
 */
import { defaultAllowedAttributes, EPub } from "@lesjoursfr/html-to-epub";
import { existsSync } from "node:fs";
import path from "node:path";
import type { EpubBuildMaterials } from "@/lib/epub/types";
import { getLogger } from "@/lib/logger";

const logger = getLogger("epub.builder");

/**
 * html-to-epub 既定の許可属性一覧は width / height を含まず <img> から自動除去するため、
 * 電子書籍リーダーの事前レイアウト計算に必要な width / height を明示許可する。
 */
const EPUB_ALLOWED_ATTRIBUTES = [...defaultAllowedAttributes, "width", "height"];

/** EPUB 目次ページの見出しおよび NCX ラベル */
export const EPUB_TOC_TITLE = "目次";

/**
 * html-to-epub のテンプレートディレクトリを解決します。
 * 実行ディレクトリ（リポジトリルート・webapp・standalone 配下）ごとの候補を順に探索し、
 * 見つからない場合は先頭の候補を返します。
 */
function getTemplatesDir(): string {
  const candidates = [
    path.resolve(
      process.cwd(),
      "webapp",
      "node_modules",
      "@lesjoursfr",
      "html-to-epub",
      "templates",
    ),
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
 * 準備済みの材料（メタデータ・チャプター・表紙・CSS）から EPUB ファイルを組み立てます。
 */
export async function buildEpub(materials: EpubBuildMaterials, outputDir: string): Promise<string> {
  const outputPath = path.join(outputDir, "instagram-feed.epub");
  const templatesDir = getTemplatesDir();

  logger.debug("Rendering EPUB file", {
    outputPath,
    templatesDir,
    chapterCount: materials.chapters.length,
  });

  const epub = new EPub(
    {
      title: materials.metadata.title,
      author: materials.metadata.author,
      publisher: materials.metadata.contact,
      cover: materials.coverPath,
      lang: materials.metadata.language ?? "ja",
      tocTitle: EPUB_TOC_TITLE,
      appendChapterTitles: false,
      content: materials.chapters,
      css: materials.cssContent,
      allowedAttributes: EPUB_ALLOWED_ATTRIBUTES,
      customOpfTemplatePath: path.join(templatesDir, "epub3", "content.opf.ejs"),
      customNcxTocTemplatePath: path.join(templatesDir, "toc.ncx.ejs"),
      customHtmlTocTemplatePath: path.join(templatesDir, "epub3", "toc.xhtml.ejs"),
      customHtmlCoverTemplatePath: path.join(templatesDir, "epub3", "cover.xhtml.ejs"),
      useSelfClosingTags: true,
    },
    outputPath,
  );

  await epub.render();
  logger.info("EPUB rendered successfully", { outputPath });
  return outputPath;
}
