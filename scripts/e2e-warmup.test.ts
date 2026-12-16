/**
 * @file Playwright E2E ルートウォームアップ (`e2e-warmup.mjs`) の単体テスト。
 */
import type { FullConfig } from "@playwright/test";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_E2E_BASE_URL,
  E2E_WARMUP_PATHS,
  resolveWarmupBaseUrl,
  warmupRoutes,
} from "./e2e-warmup.mjs";

describe("Playwright E2E ルートウォームアップ (globalSetup)", () => {
  it.each([
    {
      label: "config.projects[0].use.baseURL が最優先で参照されること",
      config: {
        projects: [{ use: { baseURL: "http://localhost:4100" } }],
      } as unknown as FullConfig,
      env: { PLAYWRIGHT_BASE_URL: "http://localhost:5100" },
      expected: "http://localhost:4100",
    },
    {
      label: "config に baseURL がない場合は PLAYWRIGHT_BASE_URL にフォールバックすること",
      config: { projects: [{ use: {} }] } as unknown as FullConfig,
      env: { PLAYWRIGHT_BASE_URL: "http://localhost:5100" },
      expected: "http://localhost:5100",
    },
    {
      label: "いずれにも未指定の場合はデフォルト URL になること",
      config: undefined,
      env: {},
      expected: DEFAULT_E2E_BASE_URL,
    },
  ])("ベース URL 解決: $label", ({ config, env, expected }) => {
    expect(resolveWarmupBaseUrl(config, env)).toBe(expected);
  });

  it("全対象ルートを順次リクエストし 200/401/405 を許容してボディを破棄すること", async () => {
    const requestedUrls: string[] = [];
    const statuses = [200, 401, 405];
    const cancelSpies = statuses.map(() => vi.fn().mockResolvedValue(undefined));
    let callIndex = 0;

    const fetchMock = vi.fn<typeof fetch>(async (url) => {
      const idx = callIndex;
      callIndex += 1;
      requestedUrls.push(url instanceof URL ? url.href : typeof url === "string" ? url : url.url);
      return {
        status: statuses[idx],
        body: { cancel: cancelSpies[idx] },
      } as unknown as Response;
    });

    await warmupRoutes({
      baseURL: "http://localhost:3100",
      paths: ["/", "/api/instagram/media", "/api/epub/demo"],
      fetchImpl: fetchMock,
    });

    expect(requestedUrls).toEqual([
      "http://localhost:3100/",
      "http://localhost:3100/api/instagram/media",
      "http://localhost:3100/api/epub/demo",
    ]);
    for (const cancelSpy of cancelSpies) {
      expect(cancelSpy).toHaveBeenCalledTimes(1);
    }
  });

  it("5xx 応答が返された場合は後続ルートへ進まずエラーで失敗すること", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce({ status: 200, body: { cancel: vi.fn() } } as unknown as Response)
      .mockResolvedValueOnce({ status: 500, body: { cancel: vi.fn() } } as unknown as Response);

    await expect(
      warmupRoutes({
        baseURL: "http://localhost:3100",
        paths: ["/", "/terms", "/privacy"],
        fetchImpl: fetchMock,
      }),
    ).rejects.toThrow("E2E warmup failed for http://localhost:3100/terms: HTTP 500");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("ウォームアップ対象に主要ページおよび全 BFF/Auth API が含まれていること", () => {
    expect(E2E_WARMUP_PATHS).toContain("/");
    expect(E2E_WARMUP_PATHS).toContain("/privacy");
    expect(E2E_WARMUP_PATHS).toContain("/terms");
    expect(E2E_WARMUP_PATHS).toContain("/data-deletion");
    expect(E2E_WARMUP_PATHS).toContain("/privacy/en");
    expect(E2E_WARMUP_PATHS).toContain("/api/auth/get-session");
    expect(E2E_WARMUP_PATHS).toContain("/api/epub");
    expect(E2E_WARMUP_PATHS).toContain("/api/epub/demo");
    expect(E2E_WARMUP_PATHS).toContain("/api/user/delete");
  });
});
