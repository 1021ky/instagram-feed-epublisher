import { configureSync, type LogRecord } from "@logtape/logtape";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureServerLogger } from "@/lib/logger";

/** Better Auth の GET / POST ハンドラを差し替えるためのテスト用モック */
const { mockHandlers } = vi.hoisted(() => ({
  mockHandlers: {
    GET: vi.fn(),
    POST: vi.fn(),
  },
}));

vi.mock("better-auth/next-js", () => ({
  toNextJsHandler: vi.fn(() => mockHandlers),
}));

vi.mock("@/lib/auth/index.server", () => ({
  auth: {},
}));

import { GET, POST } from "./route";

describe("認証ルートハンドラ (/api/auth/[...all])", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    configureServerLogger();
  });

  describe("GET ハンドラ", () => {
    it("handlers.GET を呼び出してそのレスポンスを返すこと", async () => {
      const expectedResponse = new Response("ok", { status: 200 });
      mockHandlers.GET.mockResolvedValue(expectedResponse);

      const request = new Request("https://localhost/api/auth/session", { method: "GET" });
      const response = await GET(request);

      expect(mockHandlers.GET).toHaveBeenCalledWith(request);
      expect(response).toBe(expectedResponse);
    });

    it("サインインまたはコールバック URL のセンシティブパラメータをマスクして構造化ログ出力すること", async () => {
      const records: LogRecord[] = [];
      configureSync({
        reset: true,
        sinks: {
          capture: (record) => {
            records.push(record);
          },
        },
        loggers: [
          { category: [], lowestLevel: "debug", sinks: ["capture"] },
          { category: ["logtape", "meta"], lowestLevel: null, sinks: [] },
        ],
      });
      mockHandlers.GET.mockResolvedValue(new Response("ok"));

      const request = new Request(
        "https://localhost/api/auth/callback/instagram?code=secret12345&state=mystate&Access_Token=tok999&other=public",
        {
          method: "GET",
          headers: {
            host: "localhost",
            "x-forwarded-proto": "https",
          },
        },
      );

      await GET(request);

      expect(records).toEqual([
        expect.objectContaining({
          category: ["api.auth"],
          level: "info",
          rawMessage: "Auth request",
          properties: expect.objectContaining({
            method: "GET",
            pathname: "/api/auth/callback/instagram",
            params: {
              code: "***(11)",
              state: "***(7)",
              Access_Token: "***(6)",
              other: "public",
            },
            host: "localhost",
            proto: "https",
          }),
        }),
      ]);
    });
  });

  describe("POST ハンドラ", () => {
    it("handlers.POST を呼び出してそのレスポンスを返すこと", async () => {
      const expectedResponse = new Response("created", { status: 201 });
      mockHandlers.POST.mockResolvedValue(expectedResponse);

      const request = new Request("https://localhost/api/auth/sign-in", { method: "POST" });
      const response = await POST(request);

      expect(mockHandlers.POST).toHaveBeenCalledWith(request);
      expect(response).toBe(expectedResponse);
    });
  });
});
