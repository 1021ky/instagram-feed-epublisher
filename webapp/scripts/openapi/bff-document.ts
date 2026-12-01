/**
 * @file Zod v4 スキーマの .meta() から全 BFF API の OpenAPI 3.1.0 ドキュメントを構築する。
 */
import { createDocument } from "zod-openapi";
import { UserDeleteResponseSchema } from "@/lib/auth/user-delete.schema";
import { EpubDemoRequestBodySchema, EpubRequestBodySchema } from "@/lib/epub/epub-request.schema";
import { ApiErrorResponseSchema } from "@/lib/http/api-response.schema";
import {
  InstagramHashtagsQuerySchema,
  InstagramHashtagsResponseSchema,
  InstagramMediaQuerySchema,
  InstagramMediaResponseSchema,
} from "@/lib/instagram/instagram-api.schema";

/**
 * 共通 `BffErrorResponse` スキーマを参照する JSON エラー応答定義を生成する。
 */
function jsonErrorResponse(description: string) {
  return {
    description,
    content: {
      "application/json": {
        schema: ApiErrorResponseSchema,
      },
    },
  };
}

/**
 * Meta Graph API 連携エンドポイント共通の 401 / 429 / 502 / 504 / 500 エラー応答マップを生成する。
 */
function buildGraphUpstreamErrorResponses() {
  return {
    "401": jsonErrorResponse("未ログインまたはInstagramアクセストークン失効"),
    "429": jsonErrorResponse("Meta Graph API レート制限超過"),
    "502": jsonErrorResponse("Meta Graph API 上流障害"),
    "504": jsonErrorResponse("Meta Graph API タイムアウト"),
    "500": jsonErrorResponse("サーバー内部エラー"),
  };
}

/**
 * 全 BFF API（`/api/auth/[...all]` 除く）の OpenAPI 3.1.0 ドキュメントを構築する。
 */
export function buildBffOpenApiDocument() {
  return createDocument({
    openapi: "3.1.0",
    info: {
      title: "FeedsToBook BFF API",
      version: "1.0.0",
      description:
        "Instagram投稿の取得・ハッシュタグ候補集計・EPUB生成・退会処理を提供するNext.js BFF API仕様。Zod v4スキーマを単一ソースとして生成されています。",
    },
    servers: [
      {
        url: "https://feedstobook.ksanchu.page",
        description: "Production Next.js BFF Server",
      },
    ],
    components: {
      securitySchemes: {
        sessionCookie: {
          type: "apiKey",
          in: "cookie",
          name: "better-auth.session_token",
          description: "Better Auth セッション Cookie",
        },
      },
    },
    paths: {
      "/api/instagram/media": {
        get: {
          operationId: "listInstagramFeedMedia",
          summary: "ログイン中ユーザーのInstagram投稿一覧を絞り込み取得",
          security: [{ sessionCookie: [] }],
          requestParams: {
            query: InstagramMediaQuerySchema,
          },
          responses: {
            "200": {
              description: "絞り込み済みのInstagram投稿一覧",
              content: {
                "application/json": {
                  schema: InstagramMediaResponseSchema,
                },
              },
            },
            "400": jsonErrorResponse("クエリパラメータ不正・日付範囲逆転"),
            ...buildGraphUpstreamErrorResponses(),
          },
        },
      },
      "/api/instagram/hashtags": {
        get: {
          operationId: "listHashtagSuggestions",
          summary: "直近投稿からよく使うハッシュタグ候補を集計して返却",
          security: [{ sessionCookie: [] }],
          requestParams: {
            query: InstagramHashtagsQuerySchema,
          },
          responses: {
            "200": {
              description: "集計済みのハッシュタグ候補一覧",
              content: {
                "application/json": {
                  schema: InstagramHashtagsResponseSchema,
                },
              },
            },
            "400": jsonErrorResponse("limit クエリパラメータ不正"),
            ...buildGraphUpstreamErrorResponses(),
          },
        },
      },
      "/api/user/delete": {
        post: {
          operationId: "deleteUserSession",
          summary: "Better Auth セッションおよび認証 Cookie を破棄して退会完了",
          security: [{ sessionCookie: [] }],
          responses: {
            "200": {
              description: "セッションおよび認証 Cookie の破棄成功",
              content: {
                "application/json": {
                  schema: UserDeleteResponseSchema,
                },
              },
            },
            "401": jsonErrorResponse("未ログインまたはセッション無効"),
            "500": jsonErrorResponse("サーバー内部エラー"),
          },
        },
      },
      "/api/epub": {
        post: {
          operationId: "generateEpub",
          summary: "InstagramフィードからEPUBファイルを生成して返却",
          security: [{ sessionCookie: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: EpubRequestBodySchema,
              },
            },
          },
          responses: {
            "200": {
              description: "EPUBバイナリファイルの生成成功",
              content: {
                "application/epub+zip": {
                  schema: {
                    type: "string",
                    format: "binary",
                  },
                },
              },
            },
            "400": jsonErrorResponse("リクエスト不正・排他制約違反・対象投稿0件"),
            ...buildGraphUpstreamErrorResponses(),
          },
        },
      },
      "/api/epub/demo": {
        post: {
          operationId: "generateDemoEpub",
          summary: "同梱デモデータセットからEPUBファイルを生成して返却",
          security: [],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: EpubDemoRequestBodySchema,
              },
            },
          },
          responses: {
            "200": {
              description: "デモ用EPUBバイナリファイルの生成成功",
              content: {
                "application/epub+zip": {
                  schema: {
                    type: "string",
                    format: "binary",
                  },
                },
              },
            },
            "400": jsonErrorResponse("リクエスト不正・許可されていないデモデータ・対象投稿0件"),
            "500": jsonErrorResponse("サーバー内部エラー"),
          },
        },
      },
    },
  });
}
