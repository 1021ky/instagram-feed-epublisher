/**
 * @file EPUB生成API。
 */
import { resolveInstagramAccessToken } from "@/lib/auth/index.server";
import {
  createEpubDownloadResponse,
  generateFeedEpub,
  parseEpubRequestPayload,
} from "@/lib/epub/index.server";
import { toApiErrorResponse } from "@/lib/http/index.server";
import { getLogger } from "@/lib/logger";

const logger = getLogger("api.epub");

/**
 * ユーザーのInstagramフィードからEPUBを生成します。
 */
export async function POST(request: Request) {
  try {
    const payload = parseEpubRequestPayload(await request.json());

    logger.info("EPUB generation started", {
      filter: payload.filter,
      title: payload.metadata.title,
      timeZone: payload.timeZone,
    });

    const accessToken = await resolveInstagramAccessToken(request);
    const { buffer, itemCount } = await generateFeedEpub(accessToken, payload);

    logger.info("EPUB generation completed", { itemCount });
    return createEpubDownloadResponse(buffer, "instagram-feed.epub");
  } catch (error) {
    return toApiErrorResponse(error, logger, "EPUB generation failed");
  }
}
