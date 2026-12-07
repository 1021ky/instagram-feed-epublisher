/**
 * @file Better Auth client for the Next.js UI.
 */
import { createAuthClient } from "better-auth/react";

/**
 * Better Auth client instance.
 */
export const authClient = createAuthClient();

/**
 * Instagram OAuth ログインを開始する。
 */
export async function signInWithInstagram() {
  return authClient.signIn.social({
    provider: "instagram",
    callbackURL: "/?scroll=filters",
  });
}
