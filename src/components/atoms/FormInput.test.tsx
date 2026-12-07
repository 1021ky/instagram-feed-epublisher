import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FormInput, type FormInputProps } from "./FormInput";

describe("フォーム入力欄 (FormInput)", () => {
  it.each<{
    label: string;
    props: FormInputProps;
    expectedSubstrings: string[];
    unexpectedSubstrings: string[];
  }>([
    {
      label: "通常テキスト入力（デフォルト状態）",
      props: {
        id: "subtitle-input",
        type: "text",
        placeholder: "サブタイトルを入力",
      },
      expectedSubstrings: [
        'id="subtitle-input"',
        'type="text"',
        'placeholder="サブタイトルを入力"',
        "min-h-[44px]",
        "bg-slate-50",
        "border-slate-200",
      ],
      unexpectedSubstrings: [
        "aria-invalid=",
        "border-rose-400",
        "cursor-not-allowed",
        'readOnly=""',
      ],
    },
    {
      label: "バリデーション正常状態（isInvalid=false）",
      props: {
        id: "title-input",
        type: "text",
        isInvalid: false,
      },
      expectedSubstrings: ['aria-invalid="false"', "bg-slate-50", "border-slate-200"],
      unexpectedSubstrings: ['aria-invalid="true"', "border-rose-400"],
    },
    {
      label: "バリデーションエラー状態（isInvalid=true + aria-describedby）",
      props: {
        id: "title-input",
        type: "text",
        required: true,
        "aria-required": true,
        isInvalid: true,
        "aria-describedby": "title-error",
      },
      expectedSubstrings: [
        'required=""',
        'aria-required="true"',
        'aria-invalid="true"',
        'aria-describedby="title-error"',
        "bg-rose-50/40",
        "border-rose-400",
        "focus:border-rose-500",
      ],
      unexpectedSubstrings: ["bg-slate-50", "cursor-not-allowed"],
    },
    {
      label: "読み取り専用状態（readOnly=true, type=date）",
      props: {
        id: "start-date-input",
        type: "date",
        readOnly: true,
        value: "2026-06-13",
        onChange: () => undefined,
      },
      expectedSubstrings: [
        'type="date"',
        'readOnly=""',
        'value="2026-06-13"',
        "bg-slate-100/70",
        "text-slate-600",
        "cursor-not-allowed",
      ],
      unexpectedSubstrings: ["border-rose-400"],
    },
    {
      label: "読み取り専用かつエラー状態（readOnly 見た目優先・aria-invalid 維持）",
      props: {
        type: "date",
        readOnly: true,
        isInvalid: true,
      },
      expectedSubstrings: ['readOnly=""', 'aria-invalid="true"', "cursor-not-allowed"],
      unexpectedSubstrings: ["border-rose-400"],
    },
    {
      label: "カスタム className 指定（type=url）",
      props: {
        type: "url",
        className: "mt-2",
      },
      expectedSubstrings: ['type="url"', "min-h-[44px]", "mt-2"],
      unexpectedSubstrings: [],
    },
  ])(
    "$label のとき、期待通りのスタイルと属性で描画されること",
    ({ props, expectedSubstrings, unexpectedSubstrings }) => {
      const html = renderToStaticMarkup(<FormInput {...props} />);

      for (const expected of expectedSubstrings) {
        expect(html).toContain(expected);
      }
      for (const unexpected of unexpectedSubstrings) {
        expect(html).not.toContain(unexpected);
      }
    },
  );
});
