/**
 * @file EPUB組み立てに必要な材料（テンプレート・チャプター群・表紙画像）を揃えるモジュール。
 */
import { getLogger } from "@/lib/logger";
import type { FetchMediaBinaries } from "@/lib/instagram/index.server";
import { DEFAULT_COVER_THEME_ID } from "../themes";
import type { EpubBuildMaterials, EpubInput } from "../types";
import { prepareChapters } from "./chapter-preparer";
import { renderCoverJpg } from "./cover-renderer";
import { loadLayoutCss } from "./template-renderer";

const logger = getLogger("epub.material-preparer");

/**
 * 入力データから EPUB 組み立てに必要なすべての材料（テンプレート・チャプター・表紙）を準備します。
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

  const cssContent = await loadLayoutCss();
  const chapters = await prepareChapters(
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
  );

  logger.debug("Generating cover image");
  const coverPath = await renderCoverJpg(
    input.metadata,
    outputDir,
    input.coverTheme ?? input.metadata.coverTheme ?? DEFAULT_COVER_THEME_ID,
  );
  logger.info("Cover generated", { coverPath });

  return {
    metadata: input.metadata,
    chapters,
    coverPath,
    cssContent,
  };
}
