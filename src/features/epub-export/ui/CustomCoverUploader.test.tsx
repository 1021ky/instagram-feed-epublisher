import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  CUSTOM_COVER_GUIDE_TEXT,
  CUSTOM_COVER_RATIO_ERROR,
  CUSTOM_COVER_RESOLUTION_HINT,
  CUSTOM_COVER_SIZE_ERROR,
} from "../model/custom-cover";
import { CustomCoverUploader } from "./CustomCoverUploader";

describe("カスタム表紙アップローダー (CustomCoverUploader)", () => {
  it("ガイド文言・対応解像度・対応ファイル種別を含むアップローダーを描画すること", () => {
    const html = renderToStaticMarkup(
      <CustomCoverUploader
        previewUrl={null}
        fileName={null}
        errors={[]}
        onSelectFile={() => undefined}
        onClear={() => undefined}
      />,
    );

    expect(html).toContain(CUSTOM_COVER_GUIDE_TEXT);
    expect(html).toContain(CUSTOM_COVER_RESOLUTION_HINT);
    expect(html).toContain('accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"');
    expect(html).not.toContain('role="alert"');
  });

  it("複数エラーがある場合に role=alert 内で全項目を箇条書き表示し aria-invalid=true を付与すること", () => {
    const html = renderToStaticMarkup(
      <CustomCoverUploader
        previewUrl={null}
        fileName={null}
        errors={[CUSTOM_COVER_SIZE_ERROR, CUSTOM_COVER_RATIO_ERROR]}
        onSelectFile={() => undefined}
        onClear={() => undefined}
      />,
    );

    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('role="alert"');
    expect(html).toContain(`・${CUSTOM_COVER_SIZE_ERROR}`);
    expect(html).toContain(`・${CUSTOM_COVER_RATIO_ERROR}`);
  });

  it("プレビュー URL がある場合に 1:1.6 プレビュー画像・ファイル名・削除ボタンを描画すること", () => {
    const html = renderToStaticMarkup(
      <CustomCoverUploader
        previewUrl="blob:preview-cover"
        fileName="my-cover.jpg"
        errors={[]}
        onSelectFile={() => undefined}
        onClear={() => undefined}
      />,
    );

    expect(html).toContain('src="blob:preview-cover"');
    expect(html).toContain("my-cover.jpg");
    expect(html).toContain("画像を削除");
  });
});
