/**
 * @file EPUB生成リクエストスキーマと入力正規化パーサーの単体テスト。
 */
import { describe, expect, it } from "vitest";
import {
  countEditorialGraphemes,
  EpubRequestValidationError,
  parseEpubRequestPayload,
  validateChapterTitleTemplate,
  validateEditorialText,
  validateEpubTitle,
} from "./epub-request.schema";

/** スキーマ検証テストで共通利用する有効な書籍メタデータフィクスチャ */
const validMetadata = {
  title: "My Book",
  author: "Author",
  contact: "contact@example.com",
  instagramUrl: "https://instagram.com/example",
};

describe("EPUB書籍タイトルの入力検証 (validateEpubTitle)", () => {
  it.each([
    { label: "通常タイトル", title: "100日チャレンジの記録", expected: null },
    { label: "前後空白ありの有効タイトル", title: "  My Book  ", expected: null },
    { label: "空文字", title: "", expected: "書籍タイトルを入力してください" },
    { label: "半角スペースのみ", title: "   ", expected: "書籍タイトルを入力してください" },
    {
      label: "全角スペース・タブのみ",
      title: "　\t\n",
      expected: "書籍タイトルを入力してください",
    },
  ])("タイトルが $label の場合に期待通りの検証結果を返すこと", ({ title, expected }) => {
    expect(validateEpubTitle(title)).toBe(expected);
  });
});

describe("EPUBページタイトルテンプレートの入力検証 (validateChapterTitleTemplate)", () => {
  it.each([
    { label: "デフォルト形式", template: "Post {N}: {YYYY/MM/DD}", expected: null },
    { label: "1文字の最小有効値", template: "A", expected: null },
    { label: "50文字の上限ちょうど", template: "あ".repeat(50), expected: null },
    { label: "前後空白込みでトリム後50文字", template: `  ${"a".repeat(50)}  `, expected: null },
    { label: "定義外プレースホルダー含む任意文字列", template: "記録 {foo}", expected: null },
    { label: "空文字", template: "", expected: "ページタイトルを入力してください" },
    { label: "半角スペースのみ", template: "   ", expected: "ページタイトルを入力してください" },
    {
      label: "全角スペース・タブ・改行のみ",
      template: "　\t\n",
      expected: "ページタイトルを入力してください",
    },
    {
      label: "51文字の上限超過",
      template: "あ".repeat(51),
      expected: "ページタイトルは50文字以内で入力してください",
    },
    {
      label: "途中に改行を含む",
      template: "Post {N}\n{YYYY/MM/DD}",
      expected: "ページタイトルに改行や制御文字は使用できません",
    },
    {
      label: "NUL制御文字を含む",
      template: "Post\u0000{N}",
      expected: "ページタイトルに改行や制御文字は使用できません",
    },
  ])("テンプレートが $label の場合に期待通りの検証結果を返すこと", ({ template, expected }) => {
    expect(validateChapterTitleTemplate(template)).toBe(expected);
  });
});

describe("EPUB生成リクエストの正規化パーサー (parseEpubRequestPayload)", () => {
  it("有効な最小ペイロードでデフォルトテーマ・並び順を補完し、配列を重複排除すること", () => {
    const parsed = parseEpubRequestPayload({
      filter: { maxCount: 25, hashtag: "", startDate: "" },
      metadata: {
        title: "  旅行記  ",
      },
      selectedMediaIds: ["1", "1", "2"],
      selectedCarouselChildren: {
        "1": ["c1", "c1", "c2"],
      },
    });

    expect(parsed).toEqual({
      filter: {
        hashtag: undefined,
        startDate: undefined,
        endDate: undefined,
        maxCount: 25,
      },
      metadata: {
        title: "旅行記",
        author: "",
        contact: "",
        instagramUrl: "",
        language: undefined,
        coverTheme: "navy",
      },
      coverTheme: "navy",
      sortOrder: "desc",
      chapterTitleTemplate: "Post {N}: {YYYY/MM/DD}",
      timeZone: "UTC",
      selectedMediaIds: ["1", "2"],
      excludedMediaIds: undefined,
      selectedCarouselChildren: {
        "1": ["c1", "c2"],
      },
    });
  });

  it("metadata.author / contact / instagramUrl に空文字が渡された場合も許容すること", () => {
    const parsed = parseEpubRequestPayload({
      filter: { maxCount: 10 },
      metadata: {
        title: "My Book",
        author: "",
        contact: "",
        instagramUrl: "",
      },
    });

    expect(parsed.metadata).toEqual({
      title: "My Book",
      author: "",
      contact: "",
      instagramUrl: "",
      language: undefined,
      coverTheme: "navy",
    });
  });

  it("トップレベル未指定時は metadata.coverTheme と filter.sortOrder へフォールバックすること", () => {
    const parsed = parseEpubRequestPayload({
      filter: { maxCount: 10, sortOrder: "asc" },
      metadata: {
        ...validMetadata,
        coverTheme: "ivory",
      },
    });

    expect(parsed.coverTheme).toBe("ivory");
    expect(parsed.sortOrder).toBe("asc");
    expect(parsed.metadata.coverTheme).toBe("ivory");
  });

  it.each([
    {
      label: "リクエスト本体が null",
      raw: null,
      expectedMessage: "EPUB生成リクエストの形式が不正です",
    },
    {
      label: "filter.maxCount が 0",
      raw: { filter: { maxCount: 0 }, metadata: validMetadata },
      expectedMessage: "filter.maxCount は 1 以上 500 以下の整数で指定してください",
    },
    {
      label: "filter.maxCount が小数 (0.5)",
      raw: { filter: { maxCount: 0.5 }, metadata: validMetadata },
      expectedMessage: "filter.maxCount は 1 以上 500 以下の整数で指定してください",
    },
    {
      label: "filter.maxCount が小数 (10.5)",
      raw: { filter: { maxCount: 10.5 }, metadata: validMetadata },
      expectedMessage: "filter.maxCount は 1 以上 500 以下の整数で指定してください",
    },
    {
      label: "filter.maxCount が上限超過 (501)",
      raw: { filter: { maxCount: 501 }, metadata: validMetadata },
      expectedMessage: "filter.maxCount は 1 以上 500 以下の整数で指定してください",
    },
    {
      label: "filter.maxCount が文字列",
      raw: { filter: { maxCount: "10" }, metadata: validMetadata },
      expectedMessage: "filter.maxCount は 1 以上 500 以下の整数で指定してください",
    },
    {
      label: "filter.startDate が不正形式",
      raw: { filter: { maxCount: 10, startDate: "2026/09/01" }, metadata: validMetadata },
      expectedMessage: "日付は YYYY-MM-DD 形式の有効な日付で指定してください",
    },
    {
      label: "filter.endDate が存在しない暦日 (2026-02-30)",
      raw: { filter: { maxCount: 10, endDate: "2026-02-30" }, metadata: validMetadata },
      expectedMessage: "日付は YYYY-MM-DD 形式の有効な日付で指定してください",
    },
    {
      label: "filter.startDate > filter.endDate の逆転期間",
      raw: {
        filter: { maxCount: 10, startDate: "2026-10-21", endDate: "2026-10-20" },
        metadata: validMetadata,
      },
      expectedMessage: "開始日は終了日以前の日付を指定してください",
    },
    {
      label: "selectedMediaIds の要素に非文字列が混入",
      raw: {
        filter: { maxCount: 10 },
        metadata: validMetadata,
        selectedMediaIds: [123],
      },
      expectedMessage: "selectedMediaIds は文字列配列で指定してください",
    },
    {
      label: "excludedMediaIds の要素に非文字列が混入",
      raw: {
        filter: { maxCount: 10 },
        metadata: validMetadata,
        excludedMediaIds: [null],
      },
      expectedMessage: "excludedMediaIds は文字列配列で指定してください",
    },
    {
      label: "metadata.title が空文字",
      raw: { filter: { maxCount: 10 }, metadata: { ...validMetadata, title: "" } },
      expectedMessage: "書籍タイトルを入力してください",
    },
    {
      label: "metadata.title が空白のみ",
      raw: { filter: { maxCount: 10 }, metadata: { ...validMetadata, title: "   " } },
      expectedMessage: "書籍タイトルを入力してください",
    },
    {
      label: "不正な coverTheme",
      raw: { filter: { maxCount: 10 }, metadata: validMetadata, coverTheme: "orange" },
      expectedMessage: "coverTheme の値が不正です",
    },
    {
      label: "不正な sortOrder",
      raw: { filter: { maxCount: 10 }, metadata: validMetadata, sortOrder: "random" },
      expectedMessage: "sortOrder の値が不正です",
    },
    {
      label: "selectedMediaIds と excludedMediaIds の同時指定",
      raw: {
        filter: { maxCount: 10 },
        metadata: validMetadata,
        selectedMediaIds: ["1"],
        excludedMediaIds: ["2"],
      },
      expectedMessage: "selectedMediaIds と excludedMediaIds を同時に指定することはできません",
    },
    {
      label: "chapterTitleTemplate が空文字",
      raw: { filter: { maxCount: 10 }, metadata: validMetadata, chapterTitleTemplate: "" },
      expectedMessage: "ページタイトルを入力してください",
    },
    {
      label: "chapterTitleTemplate が51文字超過",
      raw: {
        filter: { maxCount: 10 },
        metadata: validMetadata,
        chapterTitleTemplate: "a".repeat(51),
      },
      expectedMessage: "ページタイトルは50文字以内で入力してください",
    },
    {
      label: "不正な timeZone",
      raw: { filter: { maxCount: 10 }, metadata: validMetadata, timeZone: "Invalid/Zone" },
      expectedMessage: "timeZone の値が不正です",
    },
  ])(
    "不正入力 ($label) で EpubRequestValidationError を送出すること",
    ({ raw, expectedMessage }) => {
      expect(() => parseEpubRequestPayload(raw)).toThrow(EpubRequestValidationError);
      expect(() => parseEpubRequestPayload(raw)).toThrow(expectedMessage);
    },
  );
  it("スキーマ外の未定義フィールド（demoMode や items 等）は正規化結果へ含めないこと", () => {
    const parsed = parseEpubRequestPayload({
      filter: { maxCount: 5, sortOrder: "asc" },
      metadata: { title: "Demo Book", coverTheme: "purple" },
      selectedMediaIds: ["demo-001"],
      demoMode: true,
      items: [{ id: "evil" }],
    });

    expect(parsed.coverTheme).toBe("purple");
    expect(parsed.sortOrder).toBe("asc");
    expect(parsed.selectedMediaIds).toEqual(["demo-001"]);
    expect("demoMode" in parsed).toBe(false);
    expect("items" in parsed).toBe(false);
  });

  it("まえがき・あとがき・著者紹介文が空白のみの場合は未設定扱いとして正規化結果に含めないこと", () => {
    const parsed = parseEpubRequestPayload({
      filter: { maxCount: 10 },
      metadata: {
        ...validMetadata,
        preface: "   \n\t　",
        afterword: "",
        authorIntroduction: "  ",
      },
    });

    expect(parsed.metadata.preface).toBeUndefined();
    expect(parsed.metadata.afterword).toBeUndefined();
    expect(parsed.metadata.authorIntroduction).toBeUndefined();
  });

  it("まえがき・あとがき・著者紹介文の CRLF 改行を LF に正規化して保持し、正当な coverImageDataUrl も通すこと", () => {
    const validDataUrl = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff]).toString("base64")}`;
    const parsed = parseEpubRequestPayload({
      filter: { maxCount: 10 },
      metadata: {
        ...validMetadata,
        preface: "1行目\r\n2行目",
        afterword: "あとがき",
        authorIntroduction: "紹介文",
      },
      coverImageDataUrl: validDataUrl,
    });

    expect(parsed.metadata.preface).toBe("1行目\n2行目");
    expect(parsed.metadata.afterword).toBe("あとがき");
    expect(parsed.metadata.authorIntroduction).toBe("紹介文");
    expect(parsed.coverImageDataUrl).toBe(validDataUrl);
  });

  it.each([
    {
      label: "まえがきが書記素401文字で上限超過",
      raw: {
        filter: { maxCount: 10 },
        metadata: { ...validMetadata, preface: "あ".repeat(401) },
      },
      expectedMessage: "まえがきは400文字以内で入力してください",
    },
    {
      label: "あとがきが書記素401文字で上限超過",
      raw: {
        filter: { maxCount: 10 },
        metadata: { ...validMetadata, afterword: "a".repeat(401) },
      },
      expectedMessage: "あとがきは400文字以内で入力してください",
    },
    {
      label: "著者紹介文が書記素401文字で上限超過",
      raw: {
        filter: { maxCount: 10 },
        metadata: { ...validMetadata, authorIntroduction: "👨‍👩‍👧‍👦".repeat(401) },
      },
      expectedMessage: "著者紹介文は400文字以内で入力してください",
    },
    {
      label: "coverImageDataUrl が外部 HTTP URL（data URL 以外）",
      raw: {
        filter: { maxCount: 10 },
        metadata: validMetadata,
        coverImageDataUrl: "https://example.com/cover.jpg",
      },
      expectedMessage: "画像フォーマットはJPEG・PNG・WebPにしてください。",
    },
    {
      label: "coverImageDataUrl が非対応 MIME（SVG）",
      raw: {
        filter: { maxCount: 10 },
        metadata: validMetadata,
        coverImageDataUrl: `data:image/svg+xml;base64,${Buffer.from("<svg/>").toString("base64")}`,
      },
      expectedMessage: "画像フォーマットはJPEG・PNG・WebPにしてください。",
    },
    {
      label: "coverImageDataUrl が 5MB 超過",
      raw: {
        filter: { maxCount: 10 },
        metadata: validMetadata,
        coverImageDataUrl: `data:image/jpeg;base64,${Buffer.alloc(5 * 1024 * 1024 + 1).toString("base64")}`,
      },
      expectedMessage: "画像サイズは5MB以下にしてください。",
    },
  ])(
    "追加仕様の不正入力 ($label) で EpubRequestValidationError を送出すること",
    ({ raw, expectedMessage }) => {
      expect(() => parseEpubRequestPayload(raw)).toThrow(EpubRequestValidationError);
      expect(() => parseEpubRequestPayload(raw)).toThrow(expectedMessage);
    },
  );
});

describe("前付け・後付けテキストの書記素文字数検証 (countEditorialGraphemes / validateEditorialText)", () => {
  it.each([
    { label: "結合絵文字400文字ちょうど", text: "👨‍👩‍👧‍👦".repeat(400), count: 400, error: null },
    { label: "全角・半角・CRLF改行混在", text: "あA\r\n1", count: 4, error: null },
    {
      label: "結合絵文字401文字で上限超過",
      text: "👨‍👩‍👧‍👦".repeat(401),
      count: 401,
      error: "まえがきは400文字以内で入力してください",
    },
  ])("$label の文字数が $count として検証されること", ({ text, count, error }) => {
    expect(countEditorialGraphemes(text)).toBe(count);
    expect(validateEditorialText(text, "まえがき")).toBe(error);
  });
});
