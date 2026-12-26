/**
 * @file Step 3: EPUB 生成・進捗モーダル・ダウンロード操作の Page Object Model。
 */
import { readFile } from "node:fs/promises";
import type { Download, Locator, Page } from "@playwright/test";
import sharp from "sharp";
import { readEpubEntries } from "../../src/__fixtures__/epub-zip";

export type DownloadedEpubArtifact = {
  fileName: string;
  byteLength: number;
  isZipArchive: boolean;
  hasEpubMimetype: boolean;
  entryNames: string[];
};

export class EpubExportPage {
  readonly page: Page;
  readonly bookTitleInput: Locator;
  readonly customCoverRadio: Locator;
  readonly customCoverFileInput: Locator;
  readonly customCoverPreviewImage: Locator;
  readonly editorialDetailsSummary: Locator;
  readonly prefaceInput: Locator;
  readonly afterwordInput: Locator;
  readonly authorIntroInput: Locator;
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
    this.customCoverRadio = page.getByRole("radio", { name: /カスタム画像/ });
    this.customCoverFileInput = page.getByLabel(/表紙画像を選択/);
    this.customCoverPreviewImage = page.getByRole("img", {
      name: "選択したカスタム表紙のプレビュー",
    });
    this.editorialDetailsSummary = page.getByText("まえがき・あとがき・著者紹介を追加（任意）");
    this.prefaceInput = page.getByLabel("まえがき");
    this.afterwordInput = page.getByLabel("あとがき");
    this.authorIntroInput = page.getByLabel("著者紹介文");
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
   * 1400×2240 の有効な PNG 画像バッファを生成してカスタム表紙入力欄へ設定します。
   */
  async uploadValidCustomCover(): Promise<void> {
    const pngBuffer = await sharp({
      create: {
        width: 1400,
        height: 2240,
        channels: 3,
        background: { r: 30, g: 64, b: 175 },
      },
    })
      .png()
      .toBuffer();

    await this.customCoverRadio.click();
    await this.customCoverFileInput.setInputFiles({
      name: "custom-cover.png",
      mimeType: "image/png",
      buffer: pngBuffer,
    });
  }

  /**
   * まえがき・あとがき・著者紹介の折りたたみを開き、指定した文章を入力します。
   */
  async fillEditorialPages(params: {
    preface?: string;
    afterword?: string;
    authorIntroduction?: string;
  }): Promise<void> {
    await this.editorialDetailsSummary.click();
    if (params.preface !== undefined) {
      await this.prefaceInput.fill(params.preface);
    }
    if (params.afterword !== undefined) {
      await this.afterwordInput.fill(params.afterword);
    }
    if (params.authorIntroduction !== undefined) {
      await this.authorIntroInput.fill(params.authorIntroduction);
    }
  }

  /**
   * ダウンロード済みの EPUB 一時ファイルを読み取り、サイズ・ZIP シグネチャ・`application/epub+zip`・収録エントリ名を解析します。
   *
   * @param download - 検証対象の Playwright `Download` オブジェクト
   * @returns ファイル名・バイト長・ZIP ヘッダ・EPUB mimetype・エントリ一覧
   */
  async readDownloadedEpubMetadata(download: Download): Promise<DownloadedEpubArtifact> {
    const filePath = await download.path();
    if (!filePath) {
      throw new Error("Downloaded EPUB file path is unavailable.");
    }

    const buffer = await readFile(filePath);
    const isZipArchive = buffer.subarray(0, 4).toString("ascii") === "PK\u0003\u0004";
    const entryNames = isZipArchive ? Array.from(readEpubEntries(buffer).keys()) : [];
    return {
      fileName: download.suggestedFilename(),
      byteLength: buffer.byteLength,
      isZipArchive,
      hasEpubMimetype: buffer.includes("application/epub+zip"),
      entryNames,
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
