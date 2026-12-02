/**
 * @file 投稿リストの選定・ソート・カルーセル展開および並列メディア取得を行い、EPUBチャプター材料を準備するモジュール。
 */
import { saveMediaBinary } from "@/lib/epub/media-downloader";
import { sortItemsByTimestamp } from "@/lib/epub/sort";
import {
  renderChapterHtml,
  type ChapterRenderOptions,
  type loadLayoutTemplate,
} from "@/lib/epub/template-renderer";
import type { EpubChapter, EpubSortOrder } from "@/lib/epub/types";
import {
  fetchMediaBinaries,
  INSTAGRAM_MEDIA_FETCH_CONCURRENCY,
} from "@/lib/instagram/media-fetcher";
import { resolveMediaImagesForEpub } from "@/lib/instagram/media-resolver";
import type { InstagramMedia } from "@/lib/instagram/types";
import { getLogger } from "@/lib/logger";

const logger = getLogger("epub.chapter-preparer");

/**
 * `loadLayoutTemplate` が返すチャプター用 HTML / CSS テンプレート対。
 */
export type LayoutTemplate = Awaited<ReturnType<typeof loadLayoutTemplate>>;

/**
 * チャプター材料準備に必要な入力。
 */
export type ChapterPreparationInput = {
  items: InstagramMedia[];
  selectedMediaIds?: string[];
  sortOrder?: EpubSortOrder;
  selectedCarouselChildren?: Record<string, string[]>;
  template: LayoutTemplate;
  outputDir: string;
};

/**
 * 1 チャプター（1 ページ 1 画像）分の準備内容。
 * `sourceItem` は HTML 描画に使う元投稿、`downloadItem` は画像取得に使う投稿
 * （カルーセル展開時は子画像の ID・URL に差し替え済み）。
 */
type ChapterTask = {
  sourceItem: InstagramMedia;
  downloadItem: InstagramMedia;
  title: string;
  filename: string;
  renderOptions?: ChapterRenderOptions;
};

/**
 * 投稿リストからチャプター HTML 配列を同時実行数制限付きで並列準備します。
 * カルーセル展開を含めて事前にフラットなタスク列へ展開するため、
 * 完了順が前後しても投稿順・スライド順が決定的に維持されます。
 */
export async function prepareChapters(input: ChapterPreparationInput): Promise<EpubChapter[]> {
  const preparedItems = prepareItems(input.items, input.selectedMediaIds, input.sortOrder);
  const chapterTasks = planChapterTasks(preparedItems, input.selectedCarouselChildren);

  logger.debug("Downloading media for chapters", {
    itemCount: preparedItems.length,
    chapterTaskCount: chapterTasks.length,
    concurrency: INSTAGRAM_MEDIA_FETCH_CONCURRENCY,
  });

  const downloadStartTime = Date.now();
  const binaries = await fetchMediaBinaries(chapterTasks.map((task) => task.downloadItem));
  const chapters = await Promise.all(
    chapterTasks.map((task, index) =>
      prepareChapterFromTask(task, binaries[index], input.template, input.outputDir),
    ),
  );

  logger.info("Media download completed", {
    chapterCount: chapters.length,
    concurrency: INSTAGRAM_MEDIA_FETCH_CONCURRENCY,
    durationMs: Date.now() - downloadStartTime,
  });

  return chapters;
}

/**
 * 収録対象の投稿だけを抽出し、指定順（未指定時は新しい順）に並び替えます。
 * 不正な timestamp を持つ投稿は元の順序のまま末尾に配置されます。
 */
function prepareItems(
  items: InstagramMedia[],
  selectedMediaIds?: string[],
  sortOrder: EpubSortOrder = "desc",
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

/**
 * カルーセル投稿を 1 ページ 1 画像のチャプタータスクへ展開します。
 *
 * @param item - 展開対象のカルーセル投稿
 * @param selectedChildIds - 収録対象に選ばれた子要素 ID。未指定時は全画像を対象にする
 * @returns 展開したタスク列。選択が 0 枚でスキップする場合は空配列、
 *   画像を解決できず単体投稿として扱うべき場合は `null`
 */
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
    logger.info("カルーセル投稿で選択された画像が0枚のためスキップします", {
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

/**
 * 投稿リストを、投稿順・スライド順を保ったままフラットなチャプタータスク列へ展開します。
 * 単体投稿は 1 タスク、カルーセル投稿は選択された画像ごとに 1 タスクになります。
 */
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

/**
 * チャプタータスク 1 件分の画像を保存し、チャプター HTML を生成します。
 */
async function prepareChapterFromTask(
  task: ChapterTask,
  mediaBinary: Buffer,
  template: LayoutTemplate,
  outputDir: string,
): Promise<EpubChapter> {
  const imagePath = await saveMediaBinary(task.downloadItem.id, mediaBinary, outputDir);
  const html = task.renderOptions
    ? renderChapterHtml(template, task.sourceItem, `file://${imagePath}`, task.renderOptions)
    : renderChapterHtml(template, task.sourceItem, `file://${imagePath}`);

  return {
    title: task.title,
    data: html,
    filename: task.filename,
  };
}
