import { useRef, useState } from "react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { DEFAULT_CHAPTER_TITLE_TEMPLATE, resolveChapterTitle } from "@/lib/epub/chapter-title";
import { ChapterTitleField } from "./ChapterTitleField";

/** 実ブラウザ検証でプレビュー計算に用いる固定タイムスタンプ */
const sampleTimestamp = "2026-09-01T00:00:00.000Z";

/**
 * 状態変更・カーソル位置挿入・復元操作を実ブラウザ上で検証するためのラッパー。
 */
function StatefulChapterTitleField({
  initialValue = DEFAULT_CHAPTER_TITLE_TEMPLATE,
}: {
  initialValue?: string;
}) {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const previewTitle = resolveChapterTitle(value, {
    index: 1,
    timestamp: sampleTimestamp,
    timeZone: "UTC",
  });

  return (
    <ChapterTitleField
      value={value}
      onChange={setValue}
      previewTitle={previewTitle}
      inputRef={inputRef}
    />
  );
}

describe("各ページのタイトル一括設定のブラウザ操作 (ChapterTitleField)", () => {
  it("空欄入力で即時エラーになり、デフォルトに戻すボタンで復旧すること", async () => {
    const screen = await render(<StatefulChapterTitleField />);
    const input = screen.getByLabelText(/各ページのタイトル/);

    await input.fill("");
    await expect.element(input).toHaveAttribute("aria-invalid", "true");
    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("ページタイトルを入力してください");

    const resetButton = screen.getByRole("button", { name: "デフォルトに戻す" });
    const resetRect = resetButton.element().getBoundingClientRect();
    expect(resetRect.height).toBeGreaterThanOrEqual(44);

    await resetButton.click();
    await expect.element(input).toHaveValue(DEFAULT_CHAPTER_TITLE_TEMPLATE);
    await expect.element(input).toHaveAttribute("aria-invalid", "false");
  });

  it("プレースホルダーを含まない固定文字列では警告を表示し、挿入チップでカーソル位置にトークンを追加できること", async () => {
    const screen = await render(<StatefulChapterTitleField initialValue="記録 " />);
    const input = screen.getByLabelText(/各ページのタイトル/);

    await expect
      .element(screen.getByRole("status"))
      .toHaveTextContent("変数が含まれていないため、全ページ同じタイトルになります");

    const numberChip = screen.getByRole("button", { name: /投稿順 \{N\}/ });
    const dateChip = screen.getByRole("button", { name: /投稿日 \{YYYY\/MM\/DD\}/ });
    expect(numberChip.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    expect(dateChip.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(44);

    const inputEl = input.element() as HTMLInputElement;
    inputEl.focus();
    inputEl.setSelectionRange(3, 3);

    await numberChip.click();
    await expect.element(input).toHaveValue("記録 {N}");
    await expect.element(screen.getByText("記録 1")).toBeVisible();
  });

  it("50文字を超過した場合に即時エラーが表示されること", async () => {
    const screen = await render(<StatefulChapterTitleField />);
    const input = screen.getByLabelText(/各ページのタイトル/);

    await input.fill("あ".repeat(51));
    await expect.element(input).toHaveAttribute("aria-invalid", "true");
    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("ページタイトルは50文字以内で入力してください");
  });
});
