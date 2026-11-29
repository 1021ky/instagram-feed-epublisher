/**
 * @file html-to-epubを利用したEPUBビルダー。
 */
import { EPub } from "@lesjoursfr/html-to-epub";
import { existsSync } from "node:fs";
import path from "node:path";
import { buildChapters, MEDIA_DOWNLOAD_CONCURRENCY } from "@/lib/epub/chapter-builder";
import { renderCoverJpg } from "@/lib/epub/cover-renderer";
import { sortItemsByTimestamp } from "@/lib/epub/sort";
import { loadLayoutTemplate } from "@/lib/epub/template-renderer";
import { DEFAULT_COVER_THEME_ID } from "@/lib/epub/themes";
import type { EpubChapter, EpubInput, EpubMetadata } from "@/lib/epub/types";
import type { InstagramMedia } from "@/lib/instagram/types";
import { getLogger } from "@/lib/logger";

export { MEDIA_DOWNLOAD_CONCURRENCY };

const logger = getLogger("epub.builder");

type RenderEpubFileParams = {
  metadata: EpubMetadata;
  chapters: EpubChapter[];
  coverPath: string;
  cssContent: string;
  outputDir: string;
};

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
 * Instagramメディア項目からEPUBファイルを生成します。
 */
export async function buildEpub(input: EpubInput, outputDir: string): Promise<string> {
  const preparedItems = prepareItems(input.items, input.selectedMediaIds, input.sortOrder);

  logger.info("Building EPUB", {
    itemCount: preparedItems.length,
    outputDir,
    sortOrder: input.sortOrder ?? "desc",
    hasSelection: Boolean(input.selectedMediaIds?.length),
  });

  const template = await loadLayoutTemplate();
  const chapters = await buildChapters(
    preparedItems,
    template,
    outputDir,
    input.selectedCarouselChildren,
  );
  const coverPath = await buildCoverImage(input, outputDir);

  return renderEpubFile({
    metadata: input.metadata,
    chapters,
    coverPath,
    cssContent: template.cssContent,
    outputDir,
  });
}

async function buildCoverImage(input: EpubInput, outputDir: string): Promise<string> {
  logger.debug("Generating cover image");
  const coverPath = await renderCoverJpg(
    input.metadata,
    outputDir,
    input.coverTheme ?? input.metadata.coverTheme ?? DEFAULT_COVER_THEME_ID,
  );
  logger.info("Cover generated", { coverPath });
  return coverPath;
}

async function renderEpubFile({
  metadata,
  chapters,
  coverPath,
  cssContent,
  outputDir,
}: RenderEpubFileParams): Promise<string> {
  const outputPath = path.join(outputDir, "instagram-feed.epub");
  const templatesDir = getTemplatesDir();

  logger.debug("Rendering EPUB file", { outputPath, templatesDir });
  const epub = new EPub(
    {
      title: metadata.title,
      author: metadata.author,
      publisher: metadata.contact,
      cover: coverPath,
      lang: metadata.language ?? "ja",
      appendChapterTitles: false,
      content: chapters,
      css: cssContent,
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

function prepareItems(
  items: InstagramMedia[],
  selectedMediaIds?: string[],
  sortOrder: EpubInput["sortOrder"] = "desc",
): InstagramMedia[] {
  const selectedIds = selectedMediaIds?.length ? new Set(selectedMediaIds) : null;
  const filtered = items.filter((item) => (selectedIds ? selectedIds.has(item.id) : true));

  const invalidTimestampCount = filtered.filter((item) =>
    Number.isNaN(Date.parse(item.timestamp)),
  ).length;
  if (invalidTimestampCount > 0) {
    logger.debug("一部のEPUB項目で不正なtimestampを検出したため元の順序を維持します", {
      invalidTimestampCount,
    });
  }

  return sortItemsByTimestamp(filtered, sortOrder);
}
