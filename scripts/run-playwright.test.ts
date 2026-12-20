/**
 * @file Playwright 起動ラッパー（NO_PROXY ループバック自動マージ）の単体テスト。
 */
import { describe, expect, it } from "vitest";
import { buildLoopbackNoProxyValue, mergeLoopbackNoProxy } from "./run-playwright.mjs";

describe("Playwright 向け NO_PROXY ループバック自動マージ (run-playwright)", () => {
  it.each([
    {
      label: "既存設定なし",
      inputs: [undefined, undefined],
      expected: "127.0.0.1,localhost",
    },
    {
      label: "既存 NO_PROXY に外部ドメインのみ設定済み",
      inputs: [".corp.example.com, 10.0.0.0/8", undefined],
      expected: ".corp.example.com,10.0.0.0/8,127.0.0.1,localhost",
    },
    {
      label: "大文字小文字混在で重複するエントリがある場合",
      inputs: ["LOCALHOST, .internal.local", "127.0.0.1, .internal.local, "],
      expected: "LOCALHOST,.internal.local,127.0.0.1",
    },
  ])("$label の場合にループバック対象を重複なくマージすること", ({ inputs, expected }) => {
    expect(buildLoopbackNoProxyValue(...inputs)).toBe(expected);
  });

  it("元の環境変数オブジェクトを変更せず NO_PROXY と no_proxy の双方へ同一値を設定すること", () => {
    const originalEnv: Record<string, string | undefined> = {
      HTTP_PROXY: "http://proxy.example.local:8080",
      NO_PROXY: ".example.internal",
    };

    const merged = mergeLoopbackNoProxy(originalEnv);

    expect(originalEnv.NO_PROXY).toBe(".example.internal");
    expect(originalEnv.no_proxy).toBeUndefined();
    expect(merged.HTTP_PROXY).toBe("http://proxy.example.local:8080");
    expect(merged.NO_PROXY).toBe(".example.internal,127.0.0.1,localhost");
    expect(merged.no_proxy).toBe(".example.internal,127.0.0.1,localhost");
  });
});
