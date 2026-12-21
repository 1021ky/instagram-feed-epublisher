/**
 * @file EPUB生成ユースケースのオーケストレーションおよび一時ディレクトリ管理サービス（データ取得元非依存の引数渡し DI 構成）。
 */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { applyFeedFilter, type FeedFilter, type InstagramMedia } from "@/lib/instagram";
import type { FetchAuthorAvatar, FetchMediaBinaries } from "@/lib/instagram/index.server";
import { EpubRequestValidationError, type NormalizedEpubRequest } from "./epub-request.schema";
import { buildEpub } from "./internal/epub-builder";
import { prepareEpubMaterials } from "./internal/epub-material-preparer";
import type { EpubInput } from "./types";

/**
 * 絞り込み条件に基づいて EPUB 生成候補となる投稿一覧を取得するデータ取得ポート型。
 */
export type FetchMediaItems = (filter: FeedFilter) => Promise<InstagramMedia[]>;

/**
 * EPUB 生成サービス（`generateEpub`）へ注入する外部依存セット。
 * 将来的な構造化ロガー等の横断的依存も本インターフェース経由で差し込む。
 */
export interface EpubGeneratorDeps {
  /** 絞り込み条件に応じて投稿一覧を取得するデータソース関数 */
  fetchItems: FetchMediaItems;
  /** EPUB に収録するメディアのバイナリを取得する関数 */
  fetchMediaBinaries: FetchMediaBinaries;
  /** 著者紹介ページ用のプロフィールアイコンを取得する関数（未指定時はアイコンなし） */
  fetchAuthorAvatar?: FetchAuthorAvatar;
  /** 作業用一時ディレクトリのプレフィックス */
  tempPrefix: string;
}

/** EPUB の一時領域と外部メディア取得に必要な依存セット。 */
export type RenderEpubDeps = {
  /** 作業用一時ディレクトリのプレフィックス */
  tempPrefix: string;
  /** EPUB に収録するメディアのバイナリを取得する関数 */
  fetchMediaBinaries: FetchMediaBinaries;
  /** 著者紹介ページ用のプロフィールアイコンを取得する関数（未指定時はアイコンなし） */
  fetchAuthorAvatar?: FetchAuthorAvatar;
};

/**
 * EPUB 生成サービスの実行結果。
 */
export interface EpubGenerationResult {
  /** 生成された EPUB のバイナリデータ */
  buffer: Buffer;
  /** EPUB に収録された投稿件数 */
  itemCount: number;
}

/**
 * `selectedMediaIds` / `excludedMediaIds` に基づき収録対象投稿を抽出します。
 */
export function selectMediaItems(
  items: InstagramMedia[],
  selectedMediaIds?: string[],
  excludedMediaIds?: string[],
): InstagramMedia[] {
  if (selectedMediaIds?.length) {
    const selectedIds = new Set(selectedMediaIds);
    return items.filter((item) => selectedIds.has(item.id));
  }

  if (excludedMediaIds?.length) {
    const excludedIds = new Set(excludedMediaIds);
    return items.filter((item) => !excludedIds.has(item.id));
  }

  return items;
}

/**
 * 一時作業ディレクトリを作成して EPUB を生成し、バイナリ Buffer を返却します。
 * 成否に関わらず一時ディレクトリは確実に削除します。
 */
export async function renderEpubToBuffer(input: EpubInput, deps: RenderEpubDeps): Promise<Buffer> {
  const workDir = await mkdtemp(path.join(os.tmpdir(), deps.tempPrefix));
  try {
    const materials = await prepareEpubMaterials(
      input,
      workDir,
      deps.fetchMediaBinaries,
      deps.fetchAuthorAvatar,
    );
    const epubPath = await buildEpub(materials, workDir);
    return await readFile(epubPath);
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

/**
 * 注入されたデータ取得関数から投稿一覧を取得・絞り込み・選択抽出し、EPUB バイナリを生成します。
 * データ取得元（Instagram Graph API かデモサンプルか）には関与せず、共通パイプラインのみを担います。
 */
export async function generateEpub(
  payload: NormalizedEpubRequest,
  deps: EpubGeneratorDeps,
): Promise<EpubGenerationResult> {
  const items = await deps.fetchItems(payload.filter);
  const filtered = applyFeedFilter(items, payload.filter);
  const selectedItems = selectMediaItems(
    filtered,
    payload.selectedMediaIds,
    payload.excludedMediaIds,
  );

  if (selectedItems.length === 0) {
    throw new EpubRequestValidationError(
      "投稿が見つかりません。フィルター条件を確認してください。",
    );
  }

  const buffer = await renderEpubToBuffer(
    {
      items: selectedItems,
      metadata: payload.metadata,
      coverTheme: payload.coverTheme,
      ...(payload.coverImageDataUrl ? { coverImageDataUrl: payload.coverImageDataUrl } : {}),
      sortOrder: payload.sortOrder,
      chapterTitleTemplate: payload.chapterTitleTemplate,
      timeZone: payload.timeZone,
      ...(payload.selectedCarouselChildren
        ? { selectedCarouselChildren: payload.selectedCarouselChildren }
        : {}),
    },
    deps,
  );

  return { buffer, itemCount: selectedItems.length };
}
