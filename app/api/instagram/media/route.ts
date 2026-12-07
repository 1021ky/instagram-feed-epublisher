/**
 * @file Instagram 投稿一覧取得 API ルート (`GET /api/instagram/media`)。
 */
import { NextResponse } from "next/server";
import { resolveInstagramAccessToken } from "@/lib/auth/index.server";
import { toApiErrorResponse } from "@/lib/http/index.server";
import {
  fetchFilteredInstagramMedia,
  parseInstagramMediaQuery,
} from "@/lib/instagram/index.server";
import { getLogger } from "@/lib/logger";

const logger = getLogger("api.instagram.media");

/**
 * ログイン中ユーザーの Instagram 投稿一覧を条件で絞り込んで返却する。
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const filter = parseInstagramMediaQuery(url.searchParams);

    logger.info("Feed request received", { filter });

    const accessToken = await resolveInstagramAccessToken(request);
    const { items, totalCount } = await fetchFilteredInstagramMedia({ accessToken, filter });

    logger.info("Feed response sent", {
      total: totalCount,
      filtered: items.length,
    });

    return NextResponse.json({ items });
  } catch (error) {
    return toApiErrorResponse(error, logger, "Feed request failed");
  }
}
