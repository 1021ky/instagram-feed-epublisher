/**
 * @file 投稿リストの選定・ソート・カルーセル展開および並列メディア取得を行い、固定レイアウト EPUB 3 のページ配列を準備するモジュール。
 */
import { DEFAULT_TIME_ZONE, sortItemsByTimestamp } from "@/lib/format";
import { type InstagramMedia, resolveMediaImagesForEpub } from "@/lib/instagram";
import {
  fetchMediaBinaries,
  INSTAGRAM_MEDIA_FETCH_CONCURRENCY,
} from "@/lib/instagram/internal/media-fetcher";
import { getLogger } from "@/lib/logger";
import { DEFAULT_CHAPTER_TITLE_TEMPLATE, resolveChapterTitle } from "../chapter-title";
import type { EpubChapter, EpubSortOrder } from "../types";
import { paginateCaption } from "./caption-paginator";
import { saveMediaBinary } from "./media-downloader";
import { resolvePostSpreadProperties } from "./page-layout";
import { type ChapterImage, renderCaptionPageHtml, renderPhotoPageHtml } from "./template-renderer";

const logger = getLogger("epub.chapter-preparer");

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
 * 1 投稿分の固定レイアウトページ展開計画。
 */
type ChapterPlan = {
  sourceItem: InstagramMedia;
  title: string;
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
 * 1 投稿分の写真ページ群とキャプション自動分割ページ群を固定レイアウト `EpubChapter[]` へ組み立てます。
 */
async function buildPostPages(
  plan: ChapterPlan,
  images: readonly ChapterImage[],
): Promise<{ pages: EpubChapter[]; photoPageCount: number; captionPageCount: number }> {
  const captionSlices = paginateCaption({
    title: plan.title,
    caption: plan.sourceItem.caption,
  });

  const [photoHtmlList, captionHtmlList] = await Promise.all([
    Promise.all(
      images.map((image, imageIndex) =>
        renderPhotoPageHtml({
          title: plan.title,
          image,
          imageIndex,
          totalImages: images.length,
        }),
      ),
    ),
    Promise.all(
      captionSlices.map((slice) =>
        renderCaptionPageHtml({
          title: plan.title,
          caption: slice.text,
          postUrl: plan.sourceItem.permalink,
          showTitle: slice.showTitle,
          showPostLink: slice.showPostLink,
        }),
      ),
    ),
  ]);

  const totalPostPages = photoHtmlList.length + captionHtmlList.length;
  const spreadProperties = resolvePostSpreadProperties(totalPostPages);
  const pages: EpubChapter[] = [];

  for (const [imageIndex, html] of photoHtmlList.entries()) {
    const pageIndex = pages.length;
    pages.push({
      title: plan.title,
      data: html,
      filename: `${plan.sourceItem.id}-photo-${imageIndex + 1}.xhtml`,
      excludeFromToc: pageIndex > 0,
      properties: spreadProperties[pageIndex],
    });
  }

  for (const [sliceIndex, html] of captionHtmlList.entries()) {
    const pageIndex = pages.length;
    pages.push({
      title: plan.title,
      data: html,
      filename: `${plan.sourceItem.id}-caption-${sliceIndex + 1}.xhtml`,
      excludeFromToc: pageIndex > 0,
      properties: spreadProperties[pageIndex],
    });
  }

  return {
    pages,
    photoPageCount: photoHtmlList.length,
    captionPageCount: captionHtmlList.length,
  };
}

/**
 * 投稿リストから固定レイアウト用の写真ページ＋キャプションページ配列を並列準備します。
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

  const downloadStartTime = Date.now();
  const binaries = await fetchMediaBinaries(downloadTasks.map((task) => task.downloadItem));
  const savedResults = await Promise.all(
    downloadTasks.map(async (task, index) => {
      const saved = await saveMediaBinary(task.downloadItem.id, binaries[index], input.outputDir);
      return {
        chapterPlanIndex: task.chapterPlanIndex,
        image: {
          src: `file://${saved.filePath}`,
          width: saved.width,
          height: saved.height,
        } satisfies ChapterImage,
        isOptimized: saved.width !== undefined && saved.height !== undefined,
      };
    }),
  );

  let optimizedImageCount = 0;
  let fallbackImageCount = 0;
  const imagesByChapter = new Map<number, ChapterImage[]>();
  for (const result of savedResults) {
    if (result.isOptimized) {
      optimizedImageCount += 1;
    } else {
      fallbackImageCount += 1;
    }
    const images = imagesByChapter.get(result.chapterPlanIndex) ?? [];
    images.push(result.image);
    imagesByChapter.set(result.chapterPlanIndex, images);
  }

  const postResults = await Promise.all(
    chapterPlans.map((plan, index) => buildPostPages(plan, imagesByChapter.get(index) ?? [])),
  );

  const pages = postResults.flatMap((result) => result.pages);
  const photoPageCount = postResults.reduce((sum, result) => sum + result.photoPageCount, 0);
  const captionPageCount = postResults.reduce((sum, result) => sum + result.captionPageCount, 0);
  const multiPageCaptionPostCount = postResults.filter(
    (result) => result.captionPageCount > 1,
  ).length;

  logger.info("固定レイアウト EPUB ページの準備を完了しました", {
    postCount: chapterPlans.length,
    totalPageCount: pages.length,
    photoPageCount,
    captionPageCount,
    multiPageCaptionPostCount,
    concurrency: INSTAGRAM_MEDIA_FETCH_CONCURRENCY,
    durationMs: Date.now() - downloadStartTime,
    optimizedImageCount,
    fallbackImageCount,
  });

  return pages;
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
    logger.warn("一部のEPUB項目で不正なtimestampを検出したため元の順序を維持します", {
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
 * 収録対象投稿から 1 ポスト単位の構成計画配列を構築します。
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
