/**
 * @file サイトフッターおよび法的情報ページ間の App Router クライアント遷移・到達性を検証する E2E テスト。
 */
import { expect, test } from "./fixtures/test";

test.describe("法的・ポリシーページのルーティングと遷移", () => {
  test("フッターから各法的ページおよび英語版プライバシーポリシーへ遷移しトップページへ戻れること", async ({
    topLoginPage,
    legalNavigationPage,
    page,
  }) => {
    const pageErrors: Error[] = [];
    const consoleErrors: string[] = [];

    page.on("pageerror", (err) => pageErrors.push(err));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    await topLoginPage.goto();

    // 1. フッター -> プライバシーポリシー -> ページ内リンクでデータ削除手順 -> トップページ復帰
    await legalNavigationPage.clickFooterLink("プライバシーポリシー");
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(legalNavigationPage.heading).toHaveText("プライバシーポリシー");

    await legalNavigationPage.clickPageLink("データ削除手順");
    await expect(page).toHaveURL(/\/data-deletion$/);
    await expect(legalNavigationPage.heading).toHaveText("データ削除手順");

    await legalNavigationPage.clickPageLink("トップページへ戻る");
    await expect(page).toHaveURL(/\/$/);
    await expect(topLoginPage.ssoLoginButton).toBeVisible();

    // 2. フッター -> 利用規約 -> ページ内リンクでプライバシーポリシー -> トップページ復帰
    await legalNavigationPage.clickFooterLink("利用規約");
    await expect(page).toHaveURL(/\/terms$/);
    await expect(legalNavigationPage.heading).toHaveText("利用規約");

    await legalNavigationPage.clickPageLink("プライバシーポリシー");
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(legalNavigationPage.heading).toHaveText("プライバシーポリシー");

    await legalNavigationPage.clickPageLink("トップページへ戻る");
    await expect(page).toHaveURL(/\/$/);

    // 3. 英語版プライバシーポリシー -> Data Deletion Instructions -> Back to Home
    const enResponse = await legalNavigationPage.gotoEnglishPrivacy();
    expect(enResponse?.status()).toBe(200);
    await expect(legalNavigationPage.heading).toHaveText("Privacy Policy");

    await legalNavigationPage.clickPageLink("Data Deletion Instructions");
    await expect(page).toHaveURL(/\/data-deletion$/);
    await expect(legalNavigationPage.heading).toHaveText("データ削除手順");

    await legalNavigationPage.clickPageLink("トップページへ戻る");
    await expect(page).toHaveURL(/\/$/);
    await expect(topLoginPage.ssoLoginButton).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
