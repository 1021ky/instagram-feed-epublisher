/**
 * @file Step 3: EPUB 生成・進捗モーダル・ダウンロード操作の Page Object Model。
 */
import { readFile } from "node:fs/promises";
import type { Download, Locator, Page } from "@playwright/test";

export type DownloadedEpubArtifact = {
  fileName: string;
  byteLength: number;
  isZipArchive: boolean;
  hasEpubMimetype: boolean;
};

export class EpubExportPage {
  readonly page: Page;
  readonly bookTitleInput: Locator;
  readonly generateButton: Locator;
  readonly exportDialog: Locator;
  readonly completedHeading: Locator;
  readonly redownloadButton: Locator;
  readonly closeDialogButton: Locator;
  readonly completedBanner: Locator;
  readonly reopenModalButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.bookTitleInput = page.getByLabel(/書籍タイトル/);
    this.generateButton = page.getByRole("button", { name: /EPUBを生成してダウンロード/ });
    this.exportDialog = page.getByRole("dialog", {
      name: /EPUBを書き出しています|EPUBの準備ができました|エラーが発生しました/,
    });
    this.completedHeading = this.exportDialog.getByRole("heading", {
      name: "EPUBの準備ができました",
    });
    this.redownloadButton = this.exportDialog.getByRole("button", { name: "EPUBをダウンロード" });
    this.closeDialogButton = this.exportDialog.getByRole("button", { name: "閉じる" });
    this.completedBanner = page
      .getByRole("status")
      .filter({ hasText: "EPUBの書き出しが完了しました" });
    this.reopenModalButton = page.getByRole("button", { name: "ダウンロード画面を再表示" });
  }

  /**
   * EPUB 生成ボタンをクリックし、ブラウザのダウンロード完了イベントを待機して返します。
   *
   * @returns ダウンロードされた EPUB ファイルの Playwright `Download` ハンドル
   */
  async generateAndWaitForDownload(): Promise<Download> {
    const downloadPromise = this.page.waitForEvent("download");
    await this.generateButton.click();
    return downloadPromise;
  }

  /**
   * 完了モーダル内の再ダウンロードボタンをクリックし、ダウンロードイベントを返します。
   *
   * @returns 再ダウンロードされた EPUB ファイルの Playwright `Download` ハンドル
   */
  async redownloadAndWaitForDownload(): Promise<Download> {
    const downloadPromise = this.page.waitForEvent("download");
    await this.redownloadButton.click();
    return downloadPromise;
  }

  /**
   * ダウンロード済みの EPUB 一時ファイルを読み取り、サイズ・ZIP シグネチャ・`application/epub+zip` を解析します。
   *
   * @param download - 検証対象の Playwright `Download` オブジェクト
   * @returns ファイル名・バイト長・ZIP ヘッダおよび EPUB mimetype 判定結果
   */
  async readDownloadedEpubMetadata(download: Download): Promise<DownloadedEpubArtifact> {
    const filePath = await download.path();
    if (!filePath) {
      throw new Error("Downloaded EPUB file path is unavailable.");
    }

    const buffer = await readFile(filePath);
    return {
      fileName: download.suggestedFilename(),
      byteLength: buffer.byteLength,
      isZipArchive: buffer.subarray(0, 4).toString("ascii") === "PK\u0003\u0004",
      hasEpubMimetype: buffer.includes("application/epub+zip"),
    };
  }

  /**
   * エクスポート完了モーダルを閉じます。
   */
  async closeModal(): Promise<void> {
    await this.closeDialogButton.click();
  }

  /**
   * 完了バナーからエクスポートモーダルを再表示します。
   */
  async reopenModalFromBanner(): Promise<void> {
    await this.reopenModalButton.click();
  }
}
