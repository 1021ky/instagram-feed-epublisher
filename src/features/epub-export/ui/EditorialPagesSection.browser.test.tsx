import { useState } from "react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import type { EpubCustomSettings } from "@/types/ui";
import { EditorialPagesSection } from "./EditorialPagesSection";

/**
 * 折りたたみ開閉・文字数カウント・上限超過エラーを実ブラウザ上で検証するためのラッパー。
 */
function StatefulEditorialPagesSection() {
  const [settings, setSettings] = useState<EpubCustomSettings>({
    title: "本",
    author: "@alice",
    coverTheme: "navy",
    sortOrder: "asc",
    chapterTitleTemplate: "Post {N}: {YYYY/MM/DD}",
    preface: "",
    afterword: "",
    authorIntroduction: "",
  });

  const handleUpdate = <Key extends keyof EpubCustomSettings>(
    key: Key,
    value: EpubCustomSettings[Key],
  ) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  return <EditorialPagesSection settings={settings} onUpdate={handleUpdate} />;
}

describe("まえがき・あとがき・著者紹介セクションの操作 (EditorialPagesSection)", () => {
  it("折りたたみを展開して入力でき、401文字超過時に即時エラーが表示されること", async () => {
    const screen = await render(<StatefulEditorialPagesSection />);
    await screen.getByText("まえがき・あとがき・著者紹介を追加（任意）").click();

    const prefaceInput = screen.getByLabelText("まえがき");
    await prefaceInput.fill("あ".repeat(401));

    await expect.element(prefaceInput).toHaveAttribute("aria-invalid", "true");
    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("まえがきは400文字以内で入力してください");
  });
});
