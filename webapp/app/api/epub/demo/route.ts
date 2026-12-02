/**
 * @file デモ用EPUB生成API。
 */
import { generateDemoEpub } from "@/lib/epub/composition";
import { parseEpubRequestPayload } from "@/lib/epub/epub-request.schema";
import { createEpubDownloadResponse } from "@/lib/epub/http-response";
import { toApiErrorResponse } from "@/lib/http/error-response";
import { getLogger } from "@/lib/logger";

const logger = getLogger("api.epub.demo");

/**
 * 同梱のデモデータセットからEPUBを生成します。
 */
export async function POST(request: Request) {
  try {
    const payload = parseEpubRequestPayload(await request.json());

    logger.debug("Demo EPUB generation requested", {
      filter: payload.filter,
      title: payload.metadata.title,
      selectedCount: payload.selectedMediaIds?.length ?? 0,
      coverTheme: payload.coverTheme,
      sortOrder: payload.sortOrder,
      timeZone: payload.timeZone,
    });

    const { buffer, itemCount } = await generateDemoEpub(payload);

    logger.info("Demo EPUB generation completed", { itemCount });
    return createEpubDownloadResponse(buffer, "instagram-feed-demo.epub");
  } catch (error) {
    return toApiErrorResponse(error, logger, "Demo EPUB generation failed");
  }
}
