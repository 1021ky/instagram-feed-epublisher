import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { CUSTOM_COVER_RATIO_ERROR, CUSTOM_COVER_SIZE_ERROR } from "../model/custom-cover";
import { CustomCoverUploader } from "./CustomCoverUploader";

describe("カスタム表紙アップローダーの操作 (CustomCoverUploader)", () => {
  it("エラー一覧とプレビュー削除ボタンの操作が期待通りに動作すること", async () => {
    const onClear = vi.fn();
    const screen = await render(
      <CustomCoverUploader
        previewUrl="data:image/svg+xml;charset=UTF-8,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20width='50'%20height='80'%3E%3C/svg%3E"
        fileName="cover.png"
        errors={[CUSTOM_COVER_SIZE_ERROR, CUSTOM_COVER_RATIO_ERROR]}
        onSelectFile={() => undefined}
        onClear={onClear}
      />,
    );

    const alert = screen.getByRole("alert");
    await expect.element(alert).toBeVisible();
    await expect.element(alert).toMatchTextContent(CUSTOM_COVER_SIZE_ERROR);
    await expect.element(alert).toMatchTextContent(CUSTOM_COVER_RATIO_ERROR);

    const deleteButton = screen.getByRole("button", { name: "画像を削除" });
    await deleteButton.click();
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});
