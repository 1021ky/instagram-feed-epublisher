/**
 * @file Next.js キャッシュ削除スクリプト (clean.mjs) の単体テスト。
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CLEAN_TARGET_DIR_NAMES, cleanNextDistDirs } from "./clean.mjs";

/** 各テストで作成した一時ディレクトリを追跡し終了後に削除するためのリスト */
const tempDirs: string[] = [];

/**
 * テスト用の独立した一時ベースディレクトリを作成する。
 * @returns 作成した一時ディレクトリの絶対パス
 */
function createTempBaseDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "clean-next-dirs-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("Next.js ビルド・E2E キャッシュ削除 (cleanNextDistDirs)", () => {
  it.each([
    {
      label: ".next と .next-e2e の両方が存在する場合",
      existingDirs: [".next", ".next-e2e"],
      expectedRemoved: [".next", ".next-e2e"],
    },
    {
      label: ".next のみが存在する場合",
      existingDirs: [".next"],
      expectedRemoved: [".next"],
    },
    {
      label: ".next-e2e のみが存在する場合",
      existingDirs: [".next-e2e"],
      expectedRemoved: [".next-e2e"],
    },
    {
      label: "いずれのディレクトリも存在しない場合",
      existingDirs: [],
      expectedRemoved: [],
    },
  ])("$label に期待通り削除されること", ({ existingDirs, expectedRemoved }) => {
    const baseDir = createTempBaseDir();
    const keepDir = join(baseDir, "src");
    mkdirSync(keepDir, { recursive: true });
    writeFileSync(join(keepDir, "keep.txt"), "keep");

    for (const dirName of existingDirs) {
      const targetDir = join(baseDir, dirName);
      mkdirSync(targetDir, { recursive: true });
      writeFileSync(join(targetDir, "cache.txt"), "cache");
    }

    const consoleRef = { info: vi.fn() };
    const removed = cleanNextDistDirs(baseDir, consoleRef);

    expect(removed).toEqual(expectedRemoved);
    for (const dirName of CLEAN_TARGET_DIR_NAMES) {
      expect(existsSync(join(baseDir, dirName))).toBe(false);
    }
    expect(existsSync(join(keepDir, "keep.txt"))).toBe(true);
    expect(consoleRef.info).toHaveBeenCalledTimes(CLEAN_TARGET_DIR_NAMES.length);
  });
});
