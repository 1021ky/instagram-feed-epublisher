/**
 * @file EPUB組み立てに必要な材料（テンプレート・ページ群・表紙画像・サブセットTTFフォント）を揃えるモジュール。
 */
import { writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { getLogger } from "@/lib/logger";
import type { FetchAuthorAvatar, FetchMediaBinaries } from "@/lib/instagram/index.server";
import { DEFAULT_COVER_THEME_ID } from "../themes";
import type { EpubBuildMaterials, EpubChapter, EpubInput } from "../types";
import { prepareChapters } from "./chapter-preparer";
import { renderCoverJpg } from "./cover-renderer";
import { estimateAuthorHeaderHeightPx, paginateEditorialText } from "./editorial-paginator";
import { createSubsetFonts } from "./font-subsetter";
import { resolvePostSpreadProperties } from "./page-layout";
import {
  loadLayoutCss,
  renderAuthorIntroPageHtml,
  renderEditorialPageHtml,
} from "./template-renderer";

const logger = getLogger("epub.material-preparer");

/** 著者紹介ページの丸型プロフィールアイコン出力サイズ（px・2x Retina 対応） */
const AUTHOR_AVATAR_SIZE_PX = 280;

/** まえがき・あとがき・著者紹介ページの固定見出しラベル */
const PREFACE_TITLE = "まえがき";
const AFTERWORD_TITLE = "あとがき";
const AUTHOR_INTRO_TITLE = "著者紹介";

/**
 * 空白のみでない有効な任意テキストを返す（未入力時は `undefined`）。
 */
function normalizeOptionalEditorialText(value?: string): string | undefined {
  if (!value) {
    return undefined;
  }
  const normalized = value.replace(/\r\n?/g, "\n");
  return normalized.trim().length > 0 ? normalized : undefined;
}

/**
 * 取得済みプロフィールアイコンバイナリを白背景の丸型 sRGB JPEG（280×280）として一時領域へ保存します。
 */
async function saveCircularAuthorAvatar(
  binary: Uint8Array,
  outputDir: string,
): Promise<string | undefined> {
  try {
    const rawBuffer = Buffer.isBuffer(binary) ? binary : Buffer.from(binary);
    const radius = AUTHOR_AVATAR_SIZE_PX / 2;
    const circleMaskSvg = Buffer.from(
      `<svg width="${AUTHOR_AVATAR_SIZE_PX}" height="${AUTHOR_AVATAR_SIZE_PX}" xmlns="http://www.w3.org/2000/svg"><circle cx="${radius}" cy="${radius}" r="${radius}" fill="#ffffff"/></svg>`,
    );

    const maskedPng = await sharp(rawBuffer)
      .rotate()
      .resize(AUTHOR_AVATAR_SIZE_PX, AUTHOR_AVATAR_SIZE_PX, { fit: "cover" })
      .composite([{ input: circleMaskSvg, blend: "dest-in" }])
      .png()
      .toBuffer();

    const jpegBuffer = await sharp(maskedPng)
      .flatten({ background: "#ffffff" })
      .toColourspace("srgb")
      .jpeg({ quality: 85, mozjpeg: true })
      .toBuffer();

    const avatarPath = path.join(outputDir, "author-avatar.jpg");
    await writeFile(avatarPath, jpegBuffer);
    return `file://${avatarPath}`;
  } catch (error) {
    logger.warn("プロフィールアイコンの整形に失敗したためアイコンなしで続行します", {
      error: error instanceof Error ? error.message : String(error),
    });
    return undefined;
  }
}

/**
 * まえがき・あとがきテキストを自動分割し、固定レイアウト `EpubChapter[]` へ変換します。
 */
async function buildEditorialChapters(params: {
  title: string;
  text: string;
  filenamePrefix: string;
}): Promise<EpubChapter[]> {
  const slices = paginateEditorialText({
    title: params.title,
    text: params.text,
  });
  const htmlList = await Promise.all(
    slices.map((slice) =>
      renderEditorialPageHtml({
        title: params.title,
        text: slice.text,
        showTitle: slice.showTitle,
      }),
    ),
  );
  const spreadProperties = resolvePostSpreadProperties(htmlList.length);
  return htmlList.map((html, index) => ({
    title: params.title,
    data: html,
    filename: `${params.filenamePrefix}-${index + 1}.xhtml`,
    excludeFromToc: index > 0,
    properties: spreadProperties[index],
  }));
}

/**
 * 著者紹介ページを自動分割し、固定レイアウト `EpubChapter[]` へ変換します。
 */
async function buildAuthorIntroChapters(params: {
  text: string;
  author?: string;
  contact?: string;
  instagramUrl?: string;
  avatarSrc?: string;
}): Promise<EpubChapter[]> {
  const extraFirstPageHeaderHeightPx = estimateAuthorHeaderHeightPx({
    hasAvatar: Boolean(params.avatarSrc),
    author: params.author,
    instagramUrl: params.instagramUrl,
    contact: params.contact,
  });
  const slices = paginateEditorialText({
    title: AUTHOR_INTRO_TITLE,
    text: params.text,
    extraFirstPageHeaderHeightPx,
  });
  const htmlList = await Promise.all(
    slices.map((slice) =>
      renderAuthorIntroPageHtml({
        text: slice.text,
        showTitle: slice.showTitle,
        showAuthorHeader: slice.showAuthorHeader,
        author: params.author,
        contact: params.contact,
        instagramUrl: params.instagramUrl,
        avatarSrc: params.avatarSrc,
      }),
    ),
  );
  const spreadProperties = resolvePostSpreadProperties(htmlList.length);
  return htmlList.map((html, index) => ({
    title: AUTHOR_INTRO_TITLE,
    data: html,
    filename: `author-intro-${index + 1}.xhtml`,
    excludeFromToc: index > 0,
    properties: spreadProperties[index],
  }));
}

/**
 * サブセット化対象となる書籍内の全テキスト（メタデータ・前付け・後付け・各章タイトル・投稿キャプション）を収集します。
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
    input.metadata.instagramUrl,
    input.metadata.preface ?? "",
    input.metadata.afterword ?? "",
    input.metadata.authorIntroduction ?? "",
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
  fetchAuthorAvatar?: FetchAuthorAvatar,
): Promise<EpubBuildMaterials> {
  const prefaceText = normalizeOptionalEditorialText(input.metadata.preface);
  const afterwordText = normalizeOptionalEditorialText(input.metadata.afterword);
  const authorIntroText = normalizeOptionalEditorialText(input.metadata.authorIntroduction);

  logger.info("Preparing EPUB materials", {
    itemCount: input.items.length,
    outputDir,
    sortOrder: input.sortOrder ?? "desc",
    hasSelection: Boolean(input.selectedMediaIds?.length),
    hasPreface: Boolean(prefaceText),
    hasAfterword: Boolean(afterwordText),
    hasAuthorIntro: Boolean(authorIntroText),
    hasCustomCover: Boolean(input.coverImageDataUrl),
  });

  // 著者紹介ページが必要な場合は、投稿画像一括ダウンロード前にアイコンを取得して認証失効・障害を早期検知する
  const authorAvatarBinary =
    authorIntroText && fetchAuthorAvatar ? await fetchAuthorAvatar() : null;

  const [cssContent, postChapters, avatarSrc] = await Promise.all([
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
    authorAvatarBinary ? saveCircularAuthorAvatar(authorAvatarBinary, outputDir) : undefined,
  ]);

  const [prefaceChapters, afterwordChapters, authorIntroChapters] = await Promise.all([
    prefaceText
      ? buildEditorialChapters({
          title: PREFACE_TITLE,
          text: prefaceText,
          filenamePrefix: "preface",
        })
      : [],
    afterwordText
      ? buildEditorialChapters({
          title: AFTERWORD_TITLE,
          text: afterwordText,
          filenamePrefix: "afterword",
        })
      : [],
    authorIntroText
      ? buildAuthorIntroChapters({
          text: authorIntroText,
          author: input.metadata.author,
          contact: input.metadata.contact,
          instagramUrl: input.metadata.instagramUrl,
          avatarSrc,
        })
      : [],
  ]);

  const chapters = [
    ...prefaceChapters,
    ...postChapters,
    ...afterwordChapters,
    ...authorIntroChapters,
  ];

  const collectedText = collectBookTextForSubsetting(input, chapters);
  const [coverPath, subsetFonts] = await Promise.all([
    renderCoverJpg(
      input.metadata,
      outputDir,
      input.coverTheme ?? input.metadata.coverTheme ?? DEFAULT_COVER_THEME_ID,
      input.coverImageDataUrl,
    ),
    createSubsetFonts(collectedText, outputDir),
  ]);

  logger.info("EPUB materials prepared", {
    coverPath,
    pageCount: chapters.length,
    fontSubsetted: subsetFonts.isSubsetted,
    hasPreface: Boolean(prefaceText),
    hasAfterword: Boolean(afterwordText),
    hasAuthorIntro: Boolean(authorIntroText),
    hasAuthorAvatar: Boolean(avatarSrc),
    hasCustomCover: Boolean(input.coverImageDataUrl),
  });

  return {
    metadata: input.metadata,
    chapters,
    coverPath,
    cssContent,
    fontPaths: subsetFonts.fontPaths,
  };
}
