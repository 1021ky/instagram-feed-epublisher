import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_CHAPTER_TITLE_TEMPLATE } from "@/lib/epub/chapter-title";
import { ChapterTitleField } from "./ChapterTitleField";

describe("各ページのタイトル一括設定フィールド (ChapterTitleField)", () => {
  it.each([
    {
      label: "デフォルトテンプレート（正常・リセットボタン非表示）",
      value: DEFAULT_CHAPTER_TITLE_TEMPLATE,
      previewTitle: "Post 1: 2026/09/01",
      expectError: null,
      expectWarning: false,
      expectResetButton: false,
      expectPreview: true,
    },
    {
      label: "カスタムテンプレート（正常・リセットボタン表示）",
      value: "Day {N} ({YYYY/MM/DD})",
      previewTitle: "Day 1 (2026/09/01)",
      expectError: null,
      expectWarning: false,
      expectResetButton: true,
      expectPreview: true,
    },
    {
      label: "変数を含まない固定文字列（警告表示・リセットボタン表示）",
      value: "思い出の記録",
      previewTitle: "思い出の記録",
      expectError: null,
      expectWarning: true,
      expectResetButton: true,
      expectPreview: true,
    },
    {
      label: "空文字（即時エラー表示・プレビュー非表示）",
      value: "",
      previewTitle: "",
      expectError: "ページタイトルを入力してください",
      expectWarning: false,
      expectResetButton: true,
      expectPreview: false,
    },
    {
      label: "空白のみ（即時エラー表示）",
      value: "   ",
      previewTitle: "   ",
      expectError: "ページタイトルを入力してください",
      expectWarning: false,
      expectResetButton: true,
      expectPreview: false,
    },
    {
      label: "51文字超過（即時エラー表示）",
      value: "あ".repeat(51),
      previewTitle: "あ".repeat(51),
      expectError: "ページタイトルは50文字以内で入力してください",
      expectWarning: false,
      expectResetButton: true,
      expectPreview: false,
    },
  ])(
    "$label の状態を期待通りに描画すること",
    ({ value, previewTitle, expectError, expectWarning, expectResetButton, expectPreview }) => {
      const html = renderToStaticMarkup(
        <ChapterTitleField value={value} onChange={() => undefined} previewTitle={previewTitle} />,
      );

      expect(html).toContain("各ページのタイトル");
      expect(html).toContain("投稿順 {N}");
      expect(html).toContain("投稿日 {YYYY/MM/DD}");
      expect(html).toContain('aria-required="true"');

      if (expectError) {
        expect(html).toContain('role="alert"');
        expect(html).toContain(expectError);
        expect(html).toContain('aria-invalid="true"');
      } else {
        expect(html).not.toContain('role="alert"');
        expect(html).toContain('aria-invalid="false"');
      }

      if (expectWarning) {
        expect(html).toContain('role="status"');
        expect(html).toContain("変数が含まれていないため、全ページ同じタイトルになります");
        expect(html).toContain("border-amber-300");
      } else {
        expect(html).not.toContain("全ページ同じタイトルになります");
      }

      if (expectResetButton) {
        expect(html).toContain("デフォルトに戻す");
      } else {
        expect(html).not.toContain("デフォルトに戻す");
      }

      if (expectPreview) {
        expect(html).toContain("プレビュー:");
        expect(html).toContain(previewTitle);
      } else {
        expect(html).not.toContain("プレビュー:");
      }
    },
  );
});
