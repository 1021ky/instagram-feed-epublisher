/**
 * @file 投稿リストから EPUB チャプター群（画像ダウンロード＋HTML生成）を構築するビルダー。
 */
import { mapWithConcurrency } from "@/lib/epub/concurrency";
import { downloadMedia } from "@/lib/epub/media-downloader";
import {
  renderChapterHtml,
  type ChapterRenderOptions,
  type loadLayoutTemplate,
} from "@/lib/epub/template-renderer";
import type { EpubChapter } from "@/lib/epub/types";
import { resolveMediaImagesForEpub } from "@/lib/instagram/media-resolver";
import type { InstagramMedia } from "@/lib/instagram/types";
import { getLogger } from "@/lib/logger";

const logger = getLogger("epub.chapter-builder");

/**
 * メディアダウンロード時の同時実行数上限。
 * Instagram CDN への過剰な負荷およびサーバーのメモリスパイクを防ぐ。
 */
export const MEDIA_DOWNLOAD_CONCURRENCY = 5;

export type LayoutTemplate = Awaited<ReturnType<typeof loadLayoutTemplate>>;

type ChapterTask = {
  sourceItem: InstagramMedia;
  downloadItem: InstagramMedia;
  title: string;
  filename: string;
  renderOptions?: ChapterRenderOptions;
};

/**
 * 投稿リストからチャプター HTML 配列を同時実行数制限付きで並列構築します。
 * カルーセル展開を含めて事前にフラットなタスク列へ展開するため、
 * 完了順が前後しても投稿順・スライド順が決定的に維持されます。
 */
export async function buildChapters(
  items: InstagramMedia[],
  template: LayoutTemplate,
  outputDir: string,
  selectedCarouselChildren?: Record<string, string[]>,
): Promise<EpubChapter[]> {
  const chapterTasks = planChapterTasks(items, selectedCarouselChildren);

  logger.debug("Downloading media for chapters", {
    itemCount: items.length,
    chapterTaskCount: chapterTasks.length,
    concurrency: MEDIA_DOWNLOAD_CONCURRENCY,
  });

  const downloadStartTime = Date.now();
  const chapters = await mapWithConcurrency(chapterTasks, MEDIA_DOWNLOAD_CONCURRENCY, (task) =>
    buildChapterFromTask(task, template, outputDir),
  );

  logger.info("Media download completed", {
    chapterCount: chapters.length,
    concurrency: MEDIA_DOWNLOAD_CONCURRENCY,
    durationMs: Date.now() - downloadStartTime,
  });

  return chapters;
}

function expandCarouselTasks(
  item: InstagramMedia,
  selectedChildIds?: string[],
): ChapterTask[] | null {
  const resolvedImages = resolveMediaImagesForEpub(item, selectedChildIds);

  if (
    resolvedImages.length === 0 &&
    selectedChildIds !== undefined &&
    selectedChildIds.length === 0
  ) {
    logger.warn("カルーセル投稿で選択された画像が0枚のためスキップします", {
      itemId: item.id,
    });
    return [];
  }

  if (resolvedImages.length === 0) {
    return null;
  }

  const totalPages = resolvedImages.length;
  const baseTitle = item.caption?.slice(0, 32) || "Instagram Post";

  return resolvedImages.map((entry, pageIndex) => ({
    sourceItem: item,
    downloadItem: {
      ...item,
      id: totalPages > 1 ? `${item.id}_${pageIndex + 1}` : item.id,
      media_type: "IMAGE",
      media_url: entry.url,
    },
    title: totalPages > 1 ? `${baseTitle} (${pageIndex + 1}/${totalPages})` : baseTitle,
    filename: totalPages > 1 ? `${item.id}_${pageIndex + 1}.xhtml` : `${item.id}.xhtml`,
    renderOptions: { pageIndex, totalPages },
  }));
}

function planChapterTasks(
  items: InstagramMedia[],
  selectedCarouselChildren?: Record<string, string[]>,
): ChapterTask[] {
  const tasks: ChapterTask[] = [];

  for (const item of items) {
    if (item.media_type === "CAROUSEL_ALBUM") {
      const carouselTasks = expandCarouselTasks(item, selectedCarouselChildren?.[item.id]);
      if (carouselTasks !== null) {
        tasks.push(...carouselTasks);
        continue;
      }
    }

    tasks.push({
      sourceItem: item,
      downloadItem: item,
      title: item.caption?.slice(0, 32) || "Instagram Post",
      filename: `${item.id}.xhtml`,
    });
  }

  return tasks;
}

async function buildChapterFromTask(
  task: ChapterTask,
  template: LayoutTemplate,
  outputDir: string,
): Promise<EpubChapter> {
  const imagePath = await downloadMedia(task.downloadItem, outputDir);
  const html = task.renderOptions
    ? renderChapterHtml(template, task.sourceItem, `file://${imagePath}`, task.renderOptions)
    : renderChapterHtml(template, task.sourceItem, `file://${imagePath}`);

  return {
    title: task.title,
    data: html,
    filename: task.filename,
  };
}
