/**
 * @file EPUB生成ユースケースのオーケストレーションおよび一時ディレクトリ管理サービス。
 */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { sampleDemoFeedData } from "@/lib/demo/sampleData";
import { buildEpub } from "@/lib/epub/epub-builder";
import { prepareEpubMaterials } from "@/lib/epub/epub-material-preparer";
import {
  EpubRequestValidationError,
  type NormalizedEpubDemoRequest,
  type NormalizedEpubRequest,
} from "@/lib/epub/epub-request.schema";
import type { EpubInput } from "@/lib/epub/types";
import { applyFeedFilter } from "@/lib/instagram/filter-service";
import { fetchGraphMedia } from "@/lib/instagram/graph-client";
import type { InstagramMedia } from "@/lib/instagram/types";

/** 同梱デモ投稿の ID 検索用インデックス（改ざん検知・正本復元に利用） */
const sampleDemoItemsById = new Map(sampleDemoFeedData.posts.map((item) => [item.id, item]));

/**
 * 送信されたデモ投稿一覧が同梱サンプルデータと一致する許可済みアイテムのみか検証し、正本データを返す。
 */
export function resolveAllowedDemoItems(items: InstagramMedia[]): InstagramMedia[] {
  return items.map((item) => {
    const sampleItem = sampleDemoItemsById.get(item.id);
    if (!sampleItem) {
      throw new EpubRequestValidationError("許可されていないデモデータです。");
    }

    if (
      sampleItem.media_url !== item.media_url ||
      sampleItem.permalink !== item.permalink ||
      sampleItem.timestamp !== item.timestamp ||
      sampleItem.caption !== item.caption
    ) {
      throw new EpubRequestValidationError("許可されていないデモデータです。");
    }

    return sampleItem;
  });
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
export async function renderEpubToBuffer(input: EpubInput, tempPrefix = "epub-"): Promise<Buffer> {
  const workDir = await mkdtemp(path.join(os.tmpdir(), tempPrefix));
  try {
    const materials = await prepareEpubMaterials(input, workDir);
    const epubPath = await buildEpub(materials, workDir);
    return await readFile(epubPath);
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

/**
 * 認証済みユーザーの Instagram フィードを取得・絞り込みし、EPUB バイナリを生成します。
 */
export async function generateFeedEpub(params: {
  accessToken: string;
  payload: NormalizedEpubRequest;
}): Promise<{ buffer: Buffer; itemCount: number }> {
  const { accessToken, payload } = params;
  const items = await fetchGraphMedia(accessToken, { filter: payload.filter });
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
      sortOrder: payload.sortOrder,
      chapterTitleTemplate: payload.chapterTitleTemplate,
      timeZone: payload.timeZone,
      ...(payload.selectedCarouselChildren
        ? { selectedCarouselChildren: payload.selectedCarouselChildren }
        : {}),
    },
    "epub-",
  );

  return { buffer, itemCount: selectedItems.length };
}

/**
 * 同梱のデモデータセットを検証・絞り込みし、デモ用 EPUB バイナリを生成します。
 */
export async function generateDemoEpub(
  payload: NormalizedEpubDemoRequest,
): Promise<{ buffer: Buffer; itemCount: number }> {
  const items = payload.items?.length
    ? resolveAllowedDemoItems(payload.items)
    : sampleDemoFeedData.posts;
  const filtered = applyFeedFilter(items, payload.filter);

  if (filtered.length === 0) {
    throw new EpubRequestValidationError(
      "投稿が見つかりません。フィルター条件を確認してください。",
    );
  }

  const buffer = await renderEpubToBuffer(
    {
      items: filtered,
      metadata: payload.metadata,
      coverTheme: payload.coverTheme,
      sortOrder: payload.sortOrder,
      chapterTitleTemplate: payload.chapterTitleTemplate,
      timeZone: payload.timeZone,
      ...(payload.selectedCarouselChildren
        ? { selectedCarouselChildren: payload.selectedCarouselChildren }
        : {}),
    },
    "epub-demo-",
  );

  return { buffer, itemCount: filtered.length };
}
