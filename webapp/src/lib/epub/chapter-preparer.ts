/**
 * @file 投稿リストの選定・ソート・カルーセル展開および並列メディア取得を行い、EPUBチャプター材料を準備するモジュール。
 */
import { DEFAULT_CHAPTER_TITLE_TEMPLATE, resolveChapterTitle } from "@/lib/epub/chapter-title";
import { mapWithConcurrency } from "@/lib/epub/concurrency";
import { downloadMedia } from "@/lib/epub/media-downloader";
import { sortItemsByTimestamp } from "@/lib/epub/sort";
import { type ChapterImage, renderChapterHtml } from "@/lib/epub/template-renderer";
import type { EpubChapter, EpubSortOrder } from "@/lib/epub/types";
import { DEFAULT_TIME_ZONE } from "@/lib/format/date";
import { resolveMediaImagesForEpub } from "@/lib/instagram/media-resolver";
import type { InstagramMedia } from "@/lib/instagram/types";
import { getLogger } from "@/lib/logger";

const logger = getLogger("epub.chapter-preparer");

/**
 * メディアダウンロード時の同時実行数上限。
 * Instagram CDN への過剰な負荷およびサーバーのメモリスパイクを防ぐ。
 */
export const MEDIA_DOWNLOAD_CONCURRENCY = 5;

/**
 * チャプター材料準備に必要な入力。
 */
export type ChapterPreparationInput = {
  items: InstagramMedia[];
  selectedMediaIds?: string[];
  sortOrder?: EpubSortOrder;
  chapterTitleTemplate?: string;
  timeZone?: string;
  selectedCarouselChildren?: Record<string, string[]>;
  outputDir: string;
};

/**
 * 1 チャプター（1 投稿 = 1 チャプター）分の構成計画。
 */
type ChapterPlan = {
  sourceItem: InstagramMedia;
  title: string;
  filename: string;
  downloadItems: InstagramMedia[];
};

/**
 * 並列ダウンロード用の単一画像取得タスク。
 */
type ImageDownloadTask = {
  chapterPlanIndex: number;
  downloadItem: InstagramMedia;
};

/**
 * 投稿リストからチャプター HTML 配列を同時実行数制限付きで並列準備します。
 * カルーセル内の複数画像も含めてフラットなダウンロードタスク列へ展開するため、
 * 完了順が前後しても投稿順・スライド順が決定的に維持されます。
 */
export async function prepareChapters(input: ChapterPreparationInput): Promise<EpubChapter[]> {
  const preparedItems = prepareItems(input.items, input.selectedMediaIds, input.sortOrder);
  const chapterPlans = planChapters(
    preparedItems,
    input.chapterTitleTemplate ?? DEFAULT_CHAPTER_TITLE_TEMPLATE,
    input.timeZone ?? DEFAULT_TIME_ZONE,
    input.selectedCarouselChildren,
  );
  const downloadTasks = flattenDownloadTasks(chapterPlans);

  logger.debug("Downloading media for chapters", {
    itemCount: preparedItems.length,
    chapterCount: chapterPlans.length,
    downloadTaskCount: downloadTasks.length,
    concurrency: MEDIA_DOWNLOAD_CONCURRENCY,
  });

  const downloadStartTime = Date.now();
  const downloadedResults = await mapWithConcurrency(
    downloadTasks,
    MEDIA_DOWNLOAD_CONCURRENCY,
    async (task) => {
      const downloaded = await downloadMedia(task.downloadItem, input.outputDir);
      return {
        chapterPlanIndex: task.chapterPlanIndex,
        image: {
          src: `file://${downloaded.filePath}`,
          width: downloaded.width,
          height: downloaded.height,
        } satisfies ChapterImage,
        isOptimized: downloaded.width !== undefined && downloaded.height !== undefined,
      };
    },
  );

  let optimizedImageCount = 0;
  let fallbackImageCount = 0;
  const imagesByChapter = new Map<number, ChapterImage[]>();
  for (const result of downloadedResults) {
    if (result.isOptimized) {
      optimizedImageCount += 1;
    } else {
      fallbackImageCount += 1;
    }
    const images = imagesByChapter.get(result.chapterPlanIndex) ?? [];
    images.push(result.image);
    imagesByChapter.set(result.chapterPlanIndex, images);
  }

  logger.info("Media download completed", {
    chapterCount: chapterPlans.length,
    concurrency: MEDIA_DOWNLOAD_CONCURRENCY,
    durationMs: Date.now() - downloadStartTime,
    optimizedImageCount,
    fallbackImageCount,
  });

  return Promise.all(
    chapterPlans.map(async (plan, index) => {
      const html = await renderChapterHtml({
        title: plan.title,
        images: imagesByChapter.get(index) ?? [],
        caption: plan.sourceItem.caption,
        postUrl: plan.sourceItem.permalink,
      });

      return {
        title: plan.title,
        data: html,
        filename: plan.filename,
      };
    }),
  );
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
 * 1投稿に含まれるダウンロード対象画像リストを解決します。
 * カルーセル投稿で子画像が 0 枚選択された場合は `null` を返し、章の収録をスキップします。
 */
function resolveDownloadItemsForPost(
  item: InstagramMedia,
  selectedChildIds?: string[],
): InstagramMedia[] | null {
  if (item.media_type !== "CAROUSEL_ALBUM") {
    return [item];
  }

  const resolvedImages = resolveMediaImagesForEpub(item, selectedChildIds);
  if (
    resolvedImages.length === 0 &&
    selectedChildIds !== undefined &&
    selectedChildIds.length === 0
  ) {
    logger.info("カルーセル投稿で選択された画像が0枚のためスキップします", {
      itemId: item.id,
    });
    return null;
  }

  if (resolvedImages.length === 0) {
    return [item];
  }

  return resolvedImages.map((entry, pageIndex) => ({
    ...item,
    id: resolvedImages.length > 1 ? `${item.id}_${pageIndex + 1}` : item.id,
    media_type: "IMAGE",
    media_url: entry.url,
  }));
}

/**
 * 収録対象投稿から 1 ポスト 1 チャプターの構成計画配列を構築します。
 * 0 枚選択でスキップされた投稿は欠番とせず、後続の掲載順番号 `{N}` を詰めて採番します。
 */
function planChapters(
  items: InstagramMedia[],
  chapterTitleTemplate: string,
  timeZone: string,
  selectedCarouselChildren?: Record<string, string[]>,
): ChapterPlan[] {
  const plans: ChapterPlan[] = [];
  let chapterIndex = 0;

  for (const item of items) {
    const downloadItems = resolveDownloadItemsForPost(item, selectedCarouselChildren?.[item.id]);
    if (!downloadItems) {
      continue;
    }

    chapterIndex += 1;
    const title = resolveChapterTitle(chapterTitleTemplate, {
      index: chapterIndex,
      timestamp: item.timestamp,
      timeZone,
    });

    plans.push({
      sourceItem: item,
      title,
      filename: `${item.id}.xhtml`,
      downloadItems,
    });
  }

  return plans;
}

/**
 * チャプター構成計画から並列ダウンロード用のフラットな画像タスク列を生成します。
 */
function flattenDownloadTasks(plans: ChapterPlan[]): ImageDownloadTask[] {
  const tasks: ImageDownloadTask[] = [];
  for (const [chapterPlanIndex, plan] of plans.entries()) {
    for (const downloadItem of plan.downloadItems) {
      tasks.push({ chapterPlanIndex, downloadItem });
    }
  }
  return tasks;
}
