/**
 * @file EPUB組み立てに必要な材料（テンプレート・ページ群・表紙画像・サブセットTTFフォント）を揃えるモジュール。
 */
import { getLogger } from "@/lib/logger";
import type { FetchMediaBinaries } from "@/lib/instagram/index.server";
import { DEFAULT_COVER_THEME_ID } from "../themes";
import type { EpubBuildMaterials, EpubChapter, EpubInput } from "../types";
import { prepareChapters } from "./chapter-preparer";
import { renderCoverJpg } from "./cover-renderer";
import { createSubsetFonts } from "./font-subsetter";
import { loadLayoutCss } from "./template-renderer";

const logger = getLogger("epub.material-preparer");

/**
 * サブセット化対象となる書籍内の全テキスト（メタデータ・各章タイトル・投稿キャプション）を収集します。
 */
function collectBookTextForSubsetting(input: EpubInput, chapters: readonly EpubChapter[]): string {
  const selectedIds = input.selectedMediaIds?.length ? new Set(input.selectedMediaIds) : null;
  const captionParts = input.items
    .filter((item) => (selectedIds ? selectedIds.has(item.id) : true))
    .map((item) => item.caption ?? "");

  return [
    input.metadata.title,
    input.metadata.subtitle ?? "",
    input.metadata.author,
    input.metadata.contact,
    ...chapters.map((chapter) => chapter.title),
    ...captionParts,
  ].join("");
}

/**
 * 入力データから EPUB 組み立てに必要なすべての材料（テンプレート・ページ・表紙・サブセットフォント）を準備します。
 */
export async function prepareEpubMaterials(
  input: EpubInput,
  outputDir: string,
  fetchMediaBinaries: FetchMediaBinaries,
): Promise<EpubBuildMaterials> {
  logger.info("Preparing EPUB materials", {
    itemCount: input.items.length,
    outputDir,
    sortOrder: input.sortOrder ?? "desc",
    hasSelection: Boolean(input.selectedMediaIds?.length),
  });

  const [cssContent, chapters] = await Promise.all([
    loadLayoutCss(),
    prepareChapters(
      {
        items: input.items,
        selectedMediaIds: input.selectedMediaIds,
        sortOrder: input.sortOrder,
        chapterTitleTemplate: input.chapterTitleTemplate,
        timeZone: input.timeZone,
        selectedCarouselChildren: input.selectedCarouselChildren,
        outputDir,
      },
      fetchMediaBinaries,
    ),
  ]);

  const collectedText = collectBookTextForSubsetting(input, chapters);
  const [coverPath, subsetFonts] = await Promise.all([
    renderCoverJpg(
      input.metadata,
      outputDir,
      input.coverTheme ?? input.metadata.coverTheme ?? DEFAULT_COVER_THEME_ID,
    ),
    createSubsetFonts(collectedText, outputDir),
  ]);

  logger.info("EPUB materials prepared", {
    coverPath,
    pageCount: chapters.length,
    fontSubsetted: subsetFonts.isSubsetted,
  });

  return {
    metadata: input.metadata,
    chapters,
    coverPath,
    cssContent,
    fontPaths: subsetFonts.fontPaths,
  };
}
