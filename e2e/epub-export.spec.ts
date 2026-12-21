/**
 * @file Step 3: EPUB 生成・ダウンロード（デモ体験およびログイン後の実 Graph API モック連携）の E2E テスト。
 *
 * 実 Next.js サーバー上で Satori・sharp・fontkit・linebreak・subset-font・html-to-epub による
 * 固定レイアウト EPUB 3 バイナリ生成および Blob 再ダウンロードが一気通貫で成功することを保証します。
 */
import { expect, test } from "./fixtures/test";

test.describe("Step 3: EPUB 生成とダウンロード", () => {
  test("デモ体験モードで選択した投稿からEPUBを生成・ダウンロードでき、完了モーダルから再ダウンロードできること", async ({
    topLoginPage,
    postListPage,
    epubExportPage,
  }) => {
    await topLoginPage.goto();
    await topLoginPage.startDemoMode();

    // デモ100件から先頭2件のみに絞り込み、短時間かつ決定論的に実 EPUB 生成を実行する
    await postListPage.deselectAll();
    await postListPage.togglePostAt(0);
    await postListPage.togglePostAt(2);
    await expect(postListPage.getPostCheckbox(0)).toBeChecked();
    await expect(postListPage.getPostCheckbox(2)).toBeChecked();
    await expect(epubExportPage.generateButton).toContainText("(2件収録)");

    const initialDownload = await epubExportPage.generateAndWaitForDownload();
    const initialArtifact = await epubExportPage.readDownloadedEpubMetadata(initialDownload);

    expect(initialArtifact.fileName).toBe("instagram-feed-demo.epub");
    expect(initialArtifact.byteLength).toBeGreaterThan(1024);
    expect(initialArtifact.isZipArchive).toBe(true);
    expect(initialArtifact.hasEpubMimetype).toBe(true);

    await expect(epubExportPage.exportDialog).toBeVisible();
    await expect(epubExportPage.completedHeading).toBeVisible();

    const redownload = await epubExportPage.redownloadAndWaitForDownload();
    const redownloadedArtifact = await epubExportPage.readDownloadedEpubMetadata(redownload);

    expect(redownloadedArtifact.fileName).toBe("instagram-feed-demo.epub");
    expect(redownloadedArtifact.byteLength).toBe(initialArtifact.byteLength);

    // モーダル (<dialog showModal()>) を閉じて inert が解除された後に完了バナーを確認する
    await epubExportPage.closeModal();
    await expect(epubExportPage.exportDialog).toBeHidden();
    await expect(epubExportPage.completedBanner).toBeVisible();

    await epubExportPage.reopenModalFromBanner();
    await expect(epubExportPage.completedHeading).toBeVisible();
  });

  test("ログイン後に取得したカルーセル含む投稿からEPUBを生成・ダウンロードできること", async ({
    topLoginPage,
    feedFilterPage,
    epubExportPage,
  }) => {
    await topLoginPage.goto();
    await topLoginPage.loginWithInstagram();

    await feedFilterPage.selectHashtagChip("京都カフェ");
    await feedFilterPage.submitFilter();
    await expect(epubExportPage.generateButton).toContainText("(3件収録)");

    const download = await epubExportPage.generateAndWaitForDownload();
    const artifact = await epubExportPage.readDownloadedEpubMetadata(download);

    expect(artifact.fileName).toBe("instagram-feed.epub");
    expect(artifact.byteLength).toBeGreaterThan(1024);
    expect(artifact.isZipArchive).toBe(true);
    expect(artifact.hasEpubMimetype).toBe(true);

    await expect(epubExportPage.completedHeading).toBeVisible();
    await epubExportPage.closeModal();
    await expect(epubExportPage.completedBanner).toBeVisible();
  });

  test("ログイン後にカスタム表紙画像とまえがき・あとがき・著者紹介（アイコン付き）を設定してEPUBを生成・ダウンロードできること", async ({
    topLoginPage,
    feedFilterPage,
    epubExportPage,
  }) => {
    await topLoginPage.goto();
    await topLoginPage.loginWithInstagram();

    await feedFilterPage.selectHashtagChip("京都カフェ");
    await feedFilterPage.submitFilter();
    await expect(epubExportPage.generateButton).toContainText("(3件収録)");

    await epubExportPage.uploadValidCustomCover();
    await expect(epubExportPage.customCoverPreviewImage).toBeVisible();

    await epubExportPage.fillEditorialPages({
      preface: "はじめに。京都のカフェ巡りをまとめました。",
      afterword: "最後までご覧いただきありがとうございました。",
      authorIntroduction: "日々のカフェ写真と記録を発信しています。",
    });

    const download = await epubExportPage.generateAndWaitForDownload();
    const artifact = await epubExportPage.readDownloadedEpubMetadata(download);

    expect(artifact.fileName).toBe("instagram-feed.epub");
    expect(artifact.byteLength).toBeGreaterThan(1024);
    expect(artifact.isZipArchive).toBe(true);
    expect(artifact.hasEpubMimetype).toBe(true);
    expect(artifact.entryNames.some((name) => name.includes("preface-1.xhtml"))).toBe(true);
    expect(artifact.entryNames.some((name) => name.includes("afterword-1.xhtml"))).toBe(true);
    expect(artifact.entryNames.some((name) => name.includes("author-intro-1.xhtml"))).toBe(true);
    expect(
      artifact.entryNames.some((name) => name.endsWith(".jpeg") || name.endsWith(".jpg")),
    ).toBe(true);

    await expect(epubExportPage.completedHeading).toBeVisible();
  });
});
