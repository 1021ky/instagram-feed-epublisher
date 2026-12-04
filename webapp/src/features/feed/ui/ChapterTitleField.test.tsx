import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_CHAPTER_TITLE_TEMPLATE } from "@/lib/epub";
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

      const hasError = expectError !== null;
      const alertMatch = /role="alert"[^>]*>([^<]+)</.exec(html);
      expect(html.includes('role="alert"')).toBe(hasError);
      expect(alertMatch?.[1] ?? null).toBe(expectError);
      expect(html).toContain(hasError ? 'aria-invalid="true"' : 'aria-invalid="false"');

      expect(html.includes('role="status"')).toBe(expectWarning);
      expect(html.includes("変数が含まれていないため、全ページ同じタイトルになります")).toBe(
        expectWarning,
      );
      expect(html.includes("border-amber-300")).toBe(expectWarning);

      expect(html.includes("デフォルトに戻す")).toBe(expectResetButton);

      expect(html.includes("プレビュー:")).toBe(expectPreview);
      const previewMatch = /プレビュー:\s*<\/span><span[^>]*>([^<]*)</.exec(html);
      expect(previewMatch?.[1] ?? null).toBe(expectPreview ? previewTitle : null);
    },
  );
});
