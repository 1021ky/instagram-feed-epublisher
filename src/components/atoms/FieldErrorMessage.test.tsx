import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FieldErrorMessage } from "./FieldErrorMessage";

describe("フォーム項目エラーメッセージ (FieldErrorMessage)", () => {
  it.each([
    {
      label: "標準エラーメッセージ表示",
      props: {
        id: "title-error",
        message: "書籍タイトルを入力してください",
      },
      expectedSubstrings: [
        'id="title-error"',
        'role="alert"',
        "text-xs",
        "font-medium",
        "text-rose-600",
        "m-0",
        "書籍タイトルを入力してください",
      ],
    },
    {
      label: "カスタム className 指定時の反映",
      props: {
        id: "date-range-error",
        message: "開始日は終了日以前の日付を指定してください",
        className: "mt-1",
      },
      expectedSubstrings: [
        'id="date-range-error"',
        'role="alert"',
        "mt-1",
        "開始日は終了日以前の日付を指定してください",
      ],
    },
  ])("$label で role=alert 付きエラー要素が描画されること", ({ props, expectedSubstrings }) => {
    const html = renderToStaticMarkup(<FieldErrorMessage {...props} />);

    for (const expected of expectedSubstrings) {
      expect(html).toContain(expected);
    }
  });

  it.each([
    { label: "未指定 (undefined)", message: undefined },
    { label: "null", message: null },
    { label: "空文字", message: "" },
  ])("message が $label の場合は何も描画しないこと", ({ message }) => {
    const html = renderToStaticMarkup(<FieldErrorMessage id="empty-error" message={message} />);

    expect(html).toBe("");
  });
});
