import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { EpubCustomSettings } from "@/types/ui";
import { EditorialPagesSection } from "./EditorialPagesSection";

/** テスト用の基本装丁設定フィクスチャ */
const baseSettings: EpubCustomSettings = {
  title: "サンプル本",
  subtitle: "",
  author: "@creator",
  coverTheme: "navy",
  sortOrder: "asc",
  chapterTitleTemplate: "Post {N}: {YYYY/MM/DD}",
  contact: "creator@example.com",
  instagramUrl: "https://instagram.com/creator",
  preface: "まえがき",
  afterword: "あとがき",
  authorIntroduction: "紹介文",
};

describe("まえがき・あとがき・著者紹介セクション (EditorialPagesSection)", () => {
  it("details 折りたたみと著者紹介 fieldset グループを描画し各入力欄と文字数カウンターを表示すること", () => {
    const html = renderToStaticMarkup(
      <EditorialPagesSection settings={baseSettings} onUpdate={() => undefined} />,
    );

    expect(html).toContain("<details");
    expect(html).toContain("まえがき・あとがき・著者紹介を追加（任意）");
    expect(html).toContain("<fieldset");
    expect(html).toContain("著者紹介</legend>");
    expect(html).toContain("4 / 400文字");
    expect(html).toContain("3 / 400文字");
    expect(html).toContain('id="epub-book-author-input"');
    expect(html).toContain('id="epub-book-contact-input"');
    expect(html).toContain('id="epub-book-instagram-url-input"');
    expect(html).toContain('id="epub-book-author-intro-input"');
  });

  it("401 文字超過時に自動で折りたたみを開きエラーメッセージと aria-invalid=true を出力すること", () => {
    const html = renderToStaticMarkup(
      <EditorialPagesSection
        settings={{ ...baseSettings, preface: "あ".repeat(401) }}
        onUpdate={() => undefined}
      />,
    );

    expect(html).toContain('open=""');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain("まえがきは400文字以内で入力してください");
  });
});
