/**
 * @file Instagram ハッシュタグ候補取得 API ルート (`GET /api/instagram/hashtags`)。
 */
import { NextResponse } from "next/server";
import { resolveInstagramAccessToken } from "@/lib/auth/session-service";
import { toApiErrorResponse } from "@/lib/http/error-response";
import { parseInstagramHashtagsQuery } from "@/lib/instagram/instagram-api.schema";
import {
  fetchHashtagSuggestionsForUser,
  HASHTAG_SCAN_MAX_POSTS,
} from "@/lib/instagram/media-feed-service";
import { getLogger } from "@/lib/logger";

export { HASHTAG_SCAN_MAX_POSTS };

const logger = getLogger("api.instagram.hashtags");

/**
 * ログイン中ユーザーの直近投稿からよく使うハッシュタグ候補を集計して返却する。
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const { limit } = parseInstagramHashtagsQuery(url.searchParams);

    logger.info("Hashtag suggestions request received", { limit });

    const accessToken = await resolveInstagramAccessToken(request);
    const { hashtags, scannedPosts } = await fetchHashtagSuggestionsForUser({
      accessToken,
      limit,
    });

    logger.info("Hashtag suggestions response sent", {
      scannedPosts,
      suggestionCount: hashtags.length,
    });

    return NextResponse.json({
      hashtags,
      scannedPosts,
    });
  } catch (error) {
    return toApiErrorResponse(error, logger, "Hashtag suggestions request failed");
  }
}
