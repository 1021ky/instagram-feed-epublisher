/**
 * @file html-to-epubを利用したEPUBビルダー。
 */
import { EPub } from "@lesjoursfr/html-to-epub";
import { existsSync } from "node:fs";
import path from "node:path";
import { DEFAULT_CHAPTER_TITLE_TEMPLATE, resolveChapterTitle } from "@/lib/epub/chapter-title";
import { renderCoverJpg } from "@/lib/epub/cover-renderer";
import { downloadMedia } from "@/lib/epub/media-downloader";
import { sortItemsByTimestamp } from "@/lib/epub/sort";
import { loadLayoutCss, renderChapterHtml } from "@/lib/epub/template-renderer";
import { DEFAULT_COVER_THEME_ID } from "@/lib/epub/themes";
import type { EpubChapter, EpubInput } from "@/lib/epub/types";
import { DEFAULT_TIME_ZONE } from "@/lib/format/date";
import { resolveMediaImagesForEpub } from "@/lib/instagram/media-resolver";
import type { InstagramMedia } from "@/lib/instagram/types";
import { getLogger } from "@/lib/logger";

const logger = getLogger("epub.builder");

/** EPUB 目次ページの見出しおよび NCX ラベル */
export const EPUB_TOC_TITLE = "目次";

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
 * 1投稿に含まれる EPUB 収録用画像をダウンロードし、`file://` パス配列を返します。
 * カルーセル投稿で子画像が 0 枚選択された場合は `null` を返し、章の収録をスキップします。
 */
async function downloadChapterImages(
  item: InstagramMedia,
  selectedCarouselChildren: EpubInput["selectedCarouselChildren"],
  outputDir: string,
): Promise<string[] | null> {
  if (item.media_type === "CAROUSEL_ALBUM") {
    const selectedChildIds = selectedCarouselChildren?.[item.id];
    const resolvedImages = resolveMediaImagesForEpub(item, selectedChildIds);

    if (
      resolvedImages.length === 0 &&
      selectedChildIds !== undefined &&
      selectedChildIds.length === 0
    ) {
      logger.warn("カルーセル投稿で選択された画像が0枚のためスキップします", {
        itemId: item.id,
      });
      return null;
    }

    if (resolvedImages.length > 0) {
      const imagePaths: string[] = [];
      for (const [pageIndex, entry] of resolvedImages.entries()) {
        const downloadItem: InstagramMedia = {
          ...item,
          id: resolvedImages.length > 1 ? `${item.id}_${pageIndex + 1}` : item.id,
          media_type: "IMAGE",
          media_url: entry.url,
        };
        const imagePath = await downloadMedia(downloadItem, outputDir);
        imagePaths.push(`file://${imagePath}`);
      }
      return imagePaths;
    }
  }

  const imagePath = await downloadMedia(item, outputDir);
  return [`file://${imagePath}`];
}

/**
 * 収録対象投稿から 1 ポスト 1 チャプターの章データ配列を構築します。
 */
async function buildChapters(
  preparedItems: InstagramMedia[],
  input: EpubInput,
  outputDir: string,
): Promise<EpubChapter[]> {
  const chapterTitleTemplate = input.chapterTitleTemplate ?? DEFAULT_CHAPTER_TITLE_TEMPLATE;
  const timeZone = input.timeZone ?? DEFAULT_TIME_ZONE;
  const chapterData: EpubChapter[] = [];
  let chapterIndex = 0;

  for (const item of preparedItems) {
    const imagePaths = await downloadChapterImages(item, input.selectedCarouselChildren, outputDir);
    if (!imagePaths) {
      continue;
    }

    chapterIndex += 1;
    const resolvedTitle = resolveChapterTitle(chapterTitleTemplate, {
      index: chapterIndex,
      timestamp: item.timestamp,
      timeZone,
    });
    const html = await renderChapterHtml({
      title: resolvedTitle,
      imagePaths,
      caption: item.caption,
      postUrl: item.permalink,
    });

    chapterData.push({
      title: resolvedTitle,
      data: html,
      filename: `${item.id}.xhtml`,
    });
  }

  return chapterData;
}

/**
 * Instagramメディア項目からEPUBファイルを生成します。
 */
export async function buildEpub(input: EpubInput, outputDir: string): Promise<string> {
  const preparedItems = prepareItems(input.items, input.selectedMediaIds, input.sortOrder);
  const chapterTitleTemplate = input.chapterTitleTemplate ?? DEFAULT_CHAPTER_TITLE_TEMPLATE;
  const timeZone = input.timeZone ?? DEFAULT_TIME_ZONE;

  logger.info("Building EPUB", {
    itemCount: preparedItems.length,
    outputDir,
    sortOrder: input.sortOrder ?? "desc",
    hasSelection: Boolean(input.selectedMediaIds?.length),
    hasCustomChapterTitle: chapterTitleTemplate !== DEFAULT_CHAPTER_TITLE_TEMPLATE,
    timeZone,
  });

  const cssContent = await loadLayoutCss();
  const chapterData = await buildChapters(preparedItems, input, outputDir);
  logger.info("Media download completed", { chapterCount: chapterData.length });

  const coverPath = await renderCoverJpg(
    input.metadata,
    outputDir,
    input.coverTheme ?? input.metadata.coverTheme ?? DEFAULT_COVER_THEME_ID,
  );
  logger.info("Cover generated", { coverPath });

  const outputPath = path.join(outputDir, "instagram-feed.epub");
  const templatesDir = getTemplatesDir();
  const epub = new EPub(
    {
      title: input.metadata.title,
      author: input.metadata.author,
      publisher: input.metadata.contact,
      cover: coverPath,
      lang: input.metadata.language ?? "ja",
      tocTitle: EPUB_TOC_TITLE,
      appendChapterTitles: false,
      content: chapterData,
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
    logger.warn("一部のEPUB項目で不正なtimestampを検出したため元の順序・文字列を維持します", {
      invalidTimestampCount,
    });
  }

  return sortItemsByTimestamp(filtered, sortOrder);
}
