/**
 * @file EPUB ドメインのサーバー専用公開 API（EPUB 生成サービス・Composition Root・リクエストパーサー・ダウンロードレスポンス）。
 */
import "server-only";

export { generateDemoEpub, generateFeedEpub } from "./composition";
export {
  type EpubGenerationResult,
  type EpubGeneratorDeps,
  type RenderEpubDeps,
  type FetchMediaItems,
  generateEpub,
  renderEpubToBuffer,
  selectMediaItems,
} from "./epub-generation-service";
export {
  EpubRequestValidationError,
  type NormalizedEpubRequest,
  parseEpubRequestPayload,
} from "./epub-request.schema";
export { createEpubDownloadResponse } from "./http-response";
