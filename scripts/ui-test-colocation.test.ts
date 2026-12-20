/**
 * @file UI コンポーネント（`src/components/{atoms,molecules,organisms}` および `src/features/*\/ui`）の
 * 1:1 単体テストコロケーション（同名 `*.test.tsx`）を機械検証するテスト。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
/** `src` ディレクトリの絶対パス */
const webappSrcDir = path.resolve(import.meta.dirname, "..", "src");

/** 1:1 コロケーション検証の対象とする汎用 UI コンポーネント層ディレクトリ */
const COMPONENT_LAYER_DIRS = [
  "components/atoms",
  "components/molecules",
  "components/organisms",
] as const;

/** テストファイル（`.test.tsx` / `.browser.test.tsx` / `.spec.tsx`）判定パターン */
const TEST_TSX_FILE_PATTERN = /\.(?:browser\.)?(?:test|spec)\.tsx$/;

/**
 * 使い捨ての `oxlint 設定テスト`（`.oxlintrc.json` の glob を効かせるため `src/` 配下へ一時配置する検証用ファイル）の
 * 判定パターン。確認中に `pnpm test:small` を並行実行しても誤検知しないよう対象外とする。
 */
const TEMP_OXLINT_CONFIG_TEST_PATTERN = /^__oxlint-/;

/** 同名 `*.test.tsx` が欠落している UI コンポーネントの検証結果 */
interface MissingUiComponentTest {
  /** `src/` 相対の実装コンポーネントパス（POSIX 形式） */
  componentPath: string;
  /** 同ディレクトリに期待されるテストファイルパス（POSIX 形式） */
  expectedTestPath: string;
}

/**
 * ファイル名が 1:1 コロケーション検証対象の実装 UI コンポーネント（`.tsx`）かどうかを判定する。
 */
function isTargetUiComponentFile(fileName: string): boolean {
  if (!fileName.endsWith(".tsx")) {
    return false;
  }
  if (fileName === "index.tsx") {
    return false;
  }
  if (TEST_TSX_FILE_PATTERN.test(fileName)) {
    return false;
  }
  if (TEMP_OXLINT_CONFIG_TEST_PATTERN.test(fileName)) {
    return false;
  }
  return true;
}

/**
 * 指定された `src/` ルート配下でコロケーション検証対象となる UI コンポーネントディレクトリ一覧を返す。
 */
function resolveTargetUiDirectories(srcRootDir: string): string[] {
  const directories: string[] = [];

  for (const relDir of COMPONENT_LAYER_DIRS) {
    const absDir = path.join(srcRootDir, relDir);
    if (fs.existsSync(absDir)) {
      directories.push(absDir);
    }
  }

  const featuresDir = path.join(srcRootDir, "features");
  if (fs.existsSync(featuresDir)) {
    const entries = fs.readdirSync(featuresDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || TEMP_OXLINT_CONFIG_TEST_PATTERN.test(entry.name)) {
        continue;
      }
      const uiDir = path.join(featuresDir, entry.name, "ui");
      if (fs.existsSync(uiDir)) {
        directories.push(uiDir);
      }
    }
  }

  return directories.sort();
}

/**
 * 指定ディレクトリ配下の実装 UI コンポーネント（`.tsx`）の絶対パスを再帰的に収集する。
 */
function collectUiComponentFiles(dir: string): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    // 並行実行テストが作成・削除する一時サブディレクトリとの競合時のみ安全にスキップする
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }

  const discovered: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (TEMP_OXLINT_CONFIG_TEST_PATTERN.test(entry.name)) {
        continue;
      }
      discovered.push(...collectUiComponentFiles(fullPath));
    } else if (entry.isFile() && isTargetUiComponentFile(entry.name)) {
      discovered.push(fullPath);
    }
  }

  return discovered.sort();
}

/**
 * 指定された `src/` ルート配下の全対象 UI コンポーネントを走査し、
 * 同ディレクトリに同名 `*.test.tsx` が存在しない一覧を返す。
 */
function inspectUiTestColocation(srcRootDir: string): {
  componentPaths: string[];
  missing: MissingUiComponentTest[];
} {
  const targetDirs = resolveTargetUiDirectories(srcRootDir);
  const componentFiles = targetDirs.flatMap((dir) => collectUiComponentFiles(dir)).sort();

  const componentPaths: string[] = [];
  const missing: MissingUiComponentTest[] = [];

  for (const componentFile of componentFiles) {
    const relComponentPath = path.relative(srcRootDir, componentFile).replaceAll("\\", "/");
    componentPaths.push(relComponentPath);

    const expectedTestFile = componentFile.replace(/\.tsx$/, ".test.tsx");
    if (!fs.existsSync(expectedTestFile)) {
      missing.push({
        componentPath: relComponentPath,
        expectedTestPath: path.relative(srcRootDir, expectedTestFile).replaceAll("\\", "/"),
      });
    }
  }

  return { componentPaths, missing };
}

describe("リポジトリ実コードの UI コンポーネント 1:1 テストコロケーション検証", () => {
  it("src/components/{atoms,molecules,organisms} および src/features/*/ui 配下の全実装 .tsx に同名 *.test.tsx が存在すること", () => {
    const { componentPaths, missing } = inspectUiTestColocation(webappSrcDir);

    expect(componentPaths.length).toBeGreaterThan(0);
    expect(componentPaths.some((p) => p.startsWith("components/atoms/"))).toBe(true);
    expect(componentPaths.some((p) => p.startsWith("components/molecules/"))).toBe(true);
    expect(componentPaths.some((p) => p.startsWith("components/organisms/"))).toBe(true);
    expect(componentPaths.some((p) => p.startsWith("features/"))).toBe(true);
    expect(missing).toEqual([]);
  });
});

describe("UI コンポーネント 1:1 テストコロケーション検知ロジック", () => {
  /** 一時ディレクトリを用いた 1:1 コロケーション検知の検証テーブル */
  const colocationCases = [
    {
      label: "各層の実装コンポーネントに同名 .test.tsx が揃っている正常構成",
      files: [
        "components/atoms/SampleAtom.tsx",
        "components/atoms/SampleAtom.test.tsx",
        "components/molecules/SampleMolecule.tsx",
        "components/molecules/SampleMolecule.test.tsx",
        "components/organisms/SampleOrganism.tsx",
        "components/organisms/SampleOrganism.test.tsx",
        "features/sample/ui/SampleFeatureView.tsx",
        "features/sample/ui/SampleFeatureView.test.tsx",
      ],
      expectedMissing: [],
    },
    {
      label: "components/atoms に同名 .test.tsx のない実装 .tsx がある",
      files: ["components/atoms/UntestedAtom.tsx"],
      expectedMissing: [
        {
          componentPath: "components/atoms/UntestedAtom.tsx",
          expectedTestPath: "components/atoms/UntestedAtom.test.tsx",
        },
      ],
    },
    {
      label: "components/molecules に .browser.test.tsx のみがあり同名 .test.tsx が欠落している",
      files: [
        "components/molecules/BrowserOnlyMolecule.tsx",
        "components/molecules/BrowserOnlyMolecule.browser.test.tsx",
      ],
      expectedMissing: [
        {
          componentPath: "components/molecules/BrowserOnlyMolecule.tsx",
          expectedTestPath: "components/molecules/BrowserOnlyMolecule.test.tsx",
        },
      ],
    },
    {
      label: "components/organisms 配下のサブディレクトリに同名 .test.tsx がない",
      files: ["components/organisms/nested/NestedOrganism.tsx"],
      expectedMissing: [
        {
          componentPath: "components/organisms/nested/NestedOrganism.tsx",
          expectedTestPath: "components/organisms/nested/NestedOrganism.test.tsx",
        },
      ],
    },
    {
      label: "features/<domain>/ui に同名 .test.tsx のない実装 .tsx がある",
      files: [
        "features/feed/ui/TestedCard.tsx",
        "features/feed/ui/TestedCard.test.tsx",
        "features/feed/ui/UntestedCard.tsx",
      ],
      expectedMissing: [
        {
          componentPath: "features/feed/ui/UntestedCard.tsx",
          expectedTestPath: "features/feed/ui/UntestedCard.test.tsx",
        },
      ],
    },
    {
      label:
        "index.ts / index.tsx / テストファイル / 非 .tsx ヘルパー / model 配下 / oxlint 設定テスト用の一時ファイル・ディレクトリは対象外",
      files: [
        "components/atoms/index.ts",
        "components/atoms/index.tsx",
        "components/atoms/helper.ts",
        "components/atoms/Orphan.test.tsx",
        "components/atoms/Orphan.browser.test.tsx",
        "components/atoms/Orphan.spec.tsx",
        "components/atoms/__oxlint-config-test-temp.tsx",
        "components/atoms/__oxlint-config-test-dir/NestedTemp.tsx",
        "features/__oxlint-config-test-feature/ui/TempFeature.tsx",
        "features/sample/model/presenter.ts",
      ],
      expectedMissing: [],
    },
  ] as const;

  it.each(colocationCases)(
    "一時ディレクトリ構成「$label」で期待通りの欠落一覧を返すこと",
    ({ files, expectedMissing }) => {
      const tempSrcDir = fs.mkdtempSync(path.join(os.tmpdir(), "ui-test-colocation-"));
      try {
        for (const relPath of files) {
          const absPath = path.join(tempSrcDir, relPath);
          fs.mkdirSync(path.dirname(absPath), { recursive: true });
          fs.writeFileSync(absPath, "export {};\n", "utf8");
        }

        const { missing } = inspectUiTestColocation(tempSrcDir);
        expect(missing).toEqual(expectedMissing);
      } finally {
        fs.rmSync(tempSrcDir, { recursive: true, force: true });
      }
    },
  );
});
