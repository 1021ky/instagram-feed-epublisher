import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { parseHTML } from "linkedom";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import DataDeletionPage from "./data-deletion/page";
import EnglishPrivacyPage from "./privacy/en/page";
import PrivacyPage from "./privacy/page";
import TermsPage from "./terms/page";
import { SiteFooter } from "@/components/organisms";

/**
 * JSX からレンダリングされた HTML 内のすべての <a> タグの href を抽出する。
 */
function extractLinks(element: ReactElement): string[] {
  const html = renderToStaticMarkup(element);
  const { document } = parseHTML(html);
  const anchors = Array.from(document.querySelectorAll("a"));
  return anchors
    .map((a) => a.getAttribute("href"))
    .filter((href): href is string => typeof href === "string" && href.trim().length > 0);
}

/**
 * 単一のリンク URL が実在する内部ページまたは有効な外部・アンカーリンクかを検証し、
 * 不正な場合はエラーメッセージを返す。
 */
function validateLink(href: string): string | null {
  if (href.startsWith("/")) {
    const cleanPath = href.split("?")[0].split("#")[0];
    const targetPageFile =
      cleanPath === "/"
        ? resolve(process.cwd(), "app/page.tsx")
        : resolve(process.cwd(), `app${cleanPath}/page.tsx`);

    if (!existsSync(targetPageFile)) {
      return `リンク切れが検出されました: href="${href}" に対応するページファイル (${targetPageFile}) が存在しません。`;
    }
    return null;
  }

  if (href.startsWith("http://") || href.startsWith("https://")) {
    try {
      const parsed = new URL(href);
      if (parsed.hostname.length === 0 || !["http:", "https:"].includes(parsed.protocol)) {
        return `無効な外部リンクが検出されました: "${href}"`;
      }
      return null;
    } catch {
      return `無効な外部リンクが検出されました: "${href}"`;
    }
  }

  if (href.startsWith("#") || href.startsWith("mailto:")) {
    return href.length > 1 ? null : `無効なリンクが検出されました: "${href}"`;
  }

  return `不正なリンク形式が検出されました: "${href}"`;
}

/**
 * 内部リンクが実在する App Router ページを指しているか、
 * および外部リンクが有効な URL 形式かを検証する。
 */
function verifyLinks(links: string[]) {
  expect(links.length).toBeGreaterThan(0);

  const errors = links
    .map((href) => validateLink(href))
    .filter((message): message is string => message !== null);

  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }
}

describe("サイト内リンク切れ検証テスト", () => {
  it.each([
    {
      label: "SiteFooter",
      element: <SiteFooter />,
      requiredLinks: ["/privacy", "/terms", "/data-deletion"],
    },
    {
      label: "/privacy（日本語版）",
      element: <PrivacyPage />,
      requiredLinks: ["/", "/data-deletion"],
    },
    {
      label: "/privacy/en（英語版）",
      element: <EnglishPrivacyPage />,
      requiredLinks: ["/", "/data-deletion"],
    },
    {
      label: "/terms（利用規約）",
      element: <TermsPage />,
      requiredLinks: ["/", "/privacy", "/data-deletion"],
    },
    {
      label: "/data-deletion（データ削除手順）",
      element: <DataDeletionPage />,
      requiredLinks: ["/", "/privacy", "https://www.instagram.com/accounts/manage_access/"],
    },
  ])(
    "$label のすべての内部・外部リンクが有効で必須リンクを含むこと",
    ({ element, requiredLinks }) => {
      const links = extractLinks(element);
      for (const required of requiredLinks) {
        expect(links).toContain(required);
      }
      verifyLinks(links);
    },
  );

  describe("リンク切れ検知自体の妥当性検証", () => {
    it("存在しない内部リンクを渡すとエラーをスローすること", () => {
      expect(() => verifyLinks(["/non-existent-route"])).toThrow(/リンク切れが検出されました/);
    });

    it("無効なプロトコルや形式のリンクを渡すとエラーをスローすること", () => {
      expect(() => verifyLinks(["ftp://example.com"])).toThrow(/不正なリンク形式が検出されました/);
    });
  });
});
