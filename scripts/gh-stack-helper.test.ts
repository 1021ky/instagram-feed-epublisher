/**
 * @file Stacked PR 運用ヘルパースクリプト (`.agent/skills/stacked-pr/scripts/gh-stack-helper.sh`) の単体テスト。
 */
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

/** テスト対象となるヘルパースクリプトの絶対パス */
const HELPER_SCRIPT_PATH = resolve(
  import.meta.dirname,
  "..",
  ".agent",
  "skills",
  "stacked-pr",
  "scripts",
  "gh-stack-helper.sh",
);

/** 各テストで作成した一時ディレクトリを終了後に掃除するための追跡配列 */
const tempDirs: string[] = [];

/**
 * 擬似 `gh` CLI に渡すモック状態データ。
 */
interface FakeGhState {
  stackInstalled: boolean;
  localStackTracked: boolean;
  syncExitCode?: number;
  rebaseExitCode?: number;
  stackView: {
    trunk: string;
    currentBranch: string;
    branches: Array<{
      name: string;
      isCurrent: boolean;
      isMerged: boolean;
      needsRebase: boolean;
      pr?: {
        number: number;
        state: "OPEN" | "MERGED";
        url: string;
      };
    }>;
  };
  prs: Record<
    string,
    {
      number: number;
      title: string;
      state: "OPEN" | "MERGED";
      body: string;
      baseRefName: string;
      headRefName: string;
      mergeable: string;
      mergeStateStatus: string;
      statusCheckRollup: Array<{ status?: string; conclusion?: string; state?: string }>;
      url: string;
    }
  >;
  afterRebaseMergeStateStatus?: string;
}

/**
 * テスト用の独立した Git リポジトリと擬似 `gh` CLI を含むサンドボックスを構築する。
 * @param initialState 擬似 `gh` コマンドが参照・更新する初期 JSON 状態
 * @param options Git リモート設定などの初期化オプション
 * @returns サンドボックス実行関数と状態読み取りヘルパー
 */
function createSandbox(initialState: FakeGhState, options: { singleBranchFetch?: boolean } = {}) {
  const rootDir = mkdtempSync(join(tmpdir(), "gh-stack-helper-test-"));
  tempDirs.push(rootDir);

  const repoDir = join(rootDir, "repo");
  const binDir = join(rootDir, "bin");
  const statePath = join(rootDir, "gh-state.json");
  const logPath = join(rootDir, "gh-calls.jsonl");

  mkdirSync(repoDir, { recursive: true });
  mkdirSync(binDir, { recursive: true });
  writeFileSync(statePath, JSON.stringify(initialState, null, 2), "utf8");
  writeFileSync(logPath, "", "utf8");

  spawnSync("git", ["init", "-b", "main"], { cwd: repoDir, encoding: "utf8" });
  spawnSync("git", ["config", "user.name", "Test User"], { cwd: repoDir, encoding: "utf8" });
  spawnSync("git", ["config", "user.email", "test@example.com"], {
    cwd: repoDir,
    encoding: "utf8",
  });
  spawnSync("git", ["remote", "add", "origin", "https://example.com/owner/repo.git"], {
    cwd: repoDir,
    encoding: "utf8",
  });
  if (options.singleBranchFetch) {
    spawnSync(
      "git",
      ["config", "remote.origin.fetch", "+refs/heads/main:refs/remotes/origin/main"],
      { cwd: repoDir, encoding: "utf8" },
    );
  }
  writeFileSync(join(repoDir, "README.md"), "# test\n", "utf8");
  spawnSync("git", ["add", "README.md"], { cwd: repoDir, encoding: "utf8" });
  spawnSync("git", ["commit", "-m", "init"], { cwd: repoDir, encoding: "utf8" });

  const fakeGhPath = join(binDir, "gh");
  const fakeGhSource = `#!/usr/bin/env node
const fs = require("node:fs");
const statePath = process.env.FAKE_GH_STATE_PATH;
const logPath = process.env.FAKE_GH_LOG_PATH;
const args = process.argv.slice(2);
const state = JSON.parse(fs.readFileSync(statePath, "utf8"));

let bodyFileContent = null;
const bfIdx = args.indexOf("--body-file");
if (bfIdx !== -1 && args[bfIdx + 1] && fs.existsSync(args[bfIdx + 1])) {
  bodyFileContent = fs.readFileSync(args[bfIdx + 1], "utf8");
}
fs.appendFileSync(logPath, JSON.stringify({ args, bodyFileContent }) + "\\n", "utf8");

function save() {
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2), "utf8");
}

if (args[0] === "extension" && args[1] === "install" && args[2] === "github/gh-stack") {
  state.stackInstalled = true;
  save();
  process.exit(0);
}

if (args[0] === "stack") {
  if (!state.stackInstalled) {
    process.stderr.write("unknown command \\"stack\\" for \\"gh\\"\\n");
    process.exit(1);
  }
  const sub = args[1];
  if (sub === "--version") {
    process.stdout.write("gh stack version 0.3.0\\n");
    process.exit(0);
  }
  if (sub === "view" && args.includes("--json")) {
    if (!state.localStackTracked) {
      process.stderr.write("Not in a stack\\n");
      process.exit(2);
    }
    process.stdout.write(JSON.stringify(state.stackView));
    process.exit(0);
  }
  if (sub === "checkout") {
    state.localStackTracked = true;
    save();
    process.exit(0);
  }
  if (sub === "top") {
    state.stackView.branches.forEach((b, i) => {
      b.isCurrent = i === state.stackView.branches.length - 1;
    });
    save();
    process.exit(0);
  }
  if (sub === "init" || sub === "add" || sub === "submit" || sub === "link" || sub === "push") {
    state.localStackTracked = true;
    save();
    process.exit(0);
  }
  if (sub === "sync") {
    if (state.syncExitCode && state.syncExitCode !== 0) {
      process.exit(state.syncExitCode);
    }
    process.exit(0);
  }
  if (sub === "rebase") {
    if (state.rebaseExitCode && state.rebaseExitCode !== 0) {
      process.exit(state.rebaseExitCode);
    }
    state.stackView.branches.forEach((b) => {
      b.needsRebase = false;
    });
    if (state.afterRebaseMergeStateStatus) {
      Object.values(state.prs).forEach((pr) => {
        if (pr.state === "OPEN") {
          pr.mergeStateStatus = state.afterRebaseMergeStateStatus;
        }
      });
    }
    save();
    process.exit(0);
  }
}

if (args[0] === "pr" && args[1] === "view") {
  let targetKey = args[2] && !args[2].startsWith("-") ? String(args[2]) : null;
  let pr = null;
  if (targetKey) {
    pr = state.prs[targetKey] || Object.values(state.prs).find((p) => p.headRefName === targetKey);
  } else {
    const cur = state.stackView.branches.find((b) => b.isCurrent);
    if (cur && cur.pr) {
      pr = state.prs[String(cur.pr.number)];
    }
  }
  if (!pr) {
    process.stderr.write("no pull requests found\\n");
    process.exit(1);
  }
  if (args.includes("--jq")) {
    const jqExpr = args[args.indexOf("--jq") + 1];
    if (jqExpr.includes(".body")) {
      process.stdout.write(pr.body || "");
      process.exit(0);
    }
    if (jqExpr.includes(".number")) {
      process.stdout.write(String(pr.number));
      process.exit(0);
    }
  }
  process.stdout.write(JSON.stringify(pr));
  process.exit(0);
}

if (args[0] === "pr" && args[1] === "edit") {
  if (args.includes("--base") || args.includes("-B")) {
    process.stderr.write("GraphQL: Cannot change the base branch because the pull request is part of a stack.\\n");
    process.exit(1);
  }
  const key = String(args[2]);
  const pr = state.prs[key];
  if (!pr) {
    process.exit(1);
  }
  const tIdx = args.indexOf("--title");
  if (tIdx !== -1) {
    pr.title = args[tIdx + 1];
  }
  if (bodyFileContent !== null) {
    pr.body = bodyFileContent;
  }
  save();
  process.exit(0);
}

process.exit(0);
`;

  writeFileSync(fakeGhPath, fakeGhSource, "utf8");
  chmodSync(fakeGhPath, 0o755);

  return {
    repoDir,
    runHelper(helperArgs: string[]) {
      return spawnSync("bash", [HELPER_SCRIPT_PATH, ...helperArgs], {
        cwd: repoDir,
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: `${binDir}:${process.env.PATH ?? ""}`,
          FAKE_GH_STATE_PATH: statePath,
          FAKE_GH_LOG_PATH: logPath,
        },
      });
    },
    readState(): FakeGhState {
      return JSON.parse(readFileSync(statePath, "utf8")) as FakeGhState;
    },
    readGhCalls(): Array<{ args: string[]; bodyFileContent: string | null }> {
      const raw = existsSync(logPath) ? readFileSync(logPath, "utf8").trim() : "";
      if (!raw) {
        return [];
      }
      return raw.split("\n").map((line) => JSON.parse(line));
    },
  };
}

/**
 * 2層のオープン PR を持つ標準的なスタック初期状態を生成する。
 * @returns テスト用の FakeGhState オブジェクト
 */
function createTwoLayerOpenStackState(): FakeGhState {
  return {
    stackInstalled: true,
    localStackTracked: true,
    stackView: {
      trunk: "main",
      currentBranch: "feat/layer-2",
      branches: [
        {
          name: "feat/layer-1",
          isCurrent: false,
          isMerged: false,
          needsRebase: false,
          pr: { number: 201, state: "OPEN", url: "https://example.com/pull/201" },
        },
        {
          name: "feat/layer-2",
          isCurrent: true,
          isMerged: false,
          needsRebase: false,
          pr: { number: 202, state: "OPEN", url: "https://example.com/pull/202" },
        },
      ],
    },
    prs: {
      "201": {
        number: 201,
        title: "feat: layer 1",
        state: "OPEN",
        body: "Layer 1 summary.",
        baseRefName: "main",
        headRefName: "feat/layer-1",
        mergeable: "MERGEABLE",
        mergeStateStatus: "CLEAN",
        statusCheckRollup: [{ status: "COMPLETED", conclusion: "SUCCESS" }],
        url: "https://example.com/pull/201",
      },
      "202": {
        number: 202,
        title: "feat: layer 2",
        state: "OPEN",
        body: "Layer 2 summary.",
        baseRefName: "feat/layer-1",
        headRefName: "feat/layer-2",
        mergeable: "MERGEABLE",
        mergeStateStatus: "CLEAN",
        statusCheckRollup: [{ status: "COMPLETED", conclusion: "SUCCESS" }],
        url: "https://example.com/pull/202",
      },
    },
  };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("Stacked PR 運用ヘルパースクリプト (gh-stack-helper.sh)", () => {
  it("ensure 実行時に未導入の github/gh-stack 拡張を導入し、rerere・pushDefault・ワイルドカード fetch refspec を自動構成すること", () => {
    const initial = createTwoLayerOpenStackState();
    initial.stackInstalled = false;
    const sandbox = createSandbox(initial, { singleBranchFetch: true });

    const res = sandbox.runHelper(["ensure"]);

    expect(res.status).toBe(0);
    expect(sandbox.readState().stackInstalled).toBe(true);
    expect(
      sandbox.readGhCalls().some((c) => c.args.join(" ") === "extension install github/gh-stack"),
    ).toBe(true);

    const rerere = spawnSync("git", ["config", "--get", "rerere.enabled"], {
      cwd: sandbox.repoDir,
      encoding: "utf8",
    }).stdout.trim();
    const pushDefault = spawnSync("git", ["config", "--get", "remote.pushDefault"], {
      cwd: sandbox.repoDir,
      encoding: "utf8",
    }).stdout.trim();
    const fetchSpec = spawnSync("git", ["config", "--get", "remote.origin.fetch"], {
      cwd: sandbox.repoDir,
      encoding: "utf8",
    }).stdout.trim();

    expect(rerere).toBe("true");
    expect(pushDefault).toBe("origin");
    expect(fetchSpec).toBe("+refs/heads/*:refs/remotes/origin/*");
  });

  it.each([
    {
      label: "ブランチ名未指定の init（対話 TUI 防止）",
      args: ["init"],
      dirty: false,
      expectedError: "init requires at least one branch name",
    },
    {
      label: "ブランチ名未指定の add（対話 TUI 防止）",
      args: ["add"],
      dirty: false,
      expectedError: "add requires an explicit branch name",
    },
    {
      label: "未コミット変更が残っている状態での submit",
      args: ["submit"],
      dirty: true,
      expectedError: "Working tree is not clean",
    },
    {
      label: "対象が 1 件のみの link",
      args: ["link", "201"],
      dirty: false,
      expectedError: "link requires at least 2 branches or PR numbers",
    },
  ])(
    "$label の場合に非ゼロ終了し明確なエラーメッセージを返すこと",
    ({ args, dirty, expectedError }) => {
      const sandbox = createSandbox(createTwoLayerOpenStackState());
      if (dirty) {
        writeFileSync(join(sandbox.repoDir, "dirty.txt"), "uncommitted", "utf8");
      }

      const res = sandbox.runHelper(args);

      expect(res.status).not.toBe(0);
      expect(res.stderr).toContain(expectedError);
    },
  );

  it("中間レイヤーにチェックアウトした状態で add を呼んだ場合、自動で gh stack top へ移動してから新規レイヤーを追加すること", () => {
    const initial = createTwoLayerOpenStackState();
    initial.stackView.branches[0].isCurrent = true;
    initial.stackView.branches[1].isCurrent = false;
    const sandbox = createSandbox(initial);

    const res = sandbox.runHelper(["add", "feat/layer-3"]);

    expect(res.status).toBe(0);
    const stackCalls = sandbox
      .readGhCalls()
      .filter((c) => c.args[0] === "stack" && c.args[1] !== "--version")
      .map((c) => c.args.join(" "));
    expect(stackCalls).toEqual(["stack view --json", "stack top", "stack add feat/layer-3"]);
  });

  it("submit 実行時に --base を一切使わず Depends on と Refs を冪等に付与し、2 回目実行では不要な gh pr edit をスキップすること", () => {
    const sandbox = createSandbox(createTwoLayerOpenStackState());

    const firstRun = sandbox.runHelper([
      "submit",
      "--open",
      "--depends-on",
      "#193",
      "--issue",
      "192",
      "--title",
      "feat: updated layer 2 title",
    ]);

    expect(firstRun.status).toBe(0);
    expect(firstRun.stdout).toContain("#201 -> #202");

    const afterFirst = sandbox.readState();
    expect(afterFirst.prs["201"].body).toBe("Depends on #193\n\nRefs #192\n\nLayer 1 summary.");
    expect(afterFirst.prs["202"].body).toBe("Depends on #201\n\nRefs #192\n\nLayer 2 summary.");
    expect(afterFirst.prs["202"].title).toBe("feat: updated layer 2 title");

    const editCallsAfterFirst = sandbox
      .readGhCalls()
      .filter((c) => c.args[0] === "pr" && c.args[1] === "edit");
    expect(editCallsAfterFirst.every((c) => !c.args.includes("--base"))).toBe(true);

    const callCountBeforeSecond = editCallsAfterFirst.length;
    const secondRun = sandbox.runHelper([
      "submit",
      "--open",
      "--depends-on",
      "193",
      "--issue",
      "192",
    ]);

    expect(secondRun.status).toBe(0);
    const editCallsAfterSecond = sandbox
      .readGhCalls()
      .filter((c) => c.args[0] === "pr" && c.args[1] === "edit");
    expect(editCallsAfterSecond).toHaveLength(callCountBeforeSecond);
  });

  it("link 実行時に既存 PR 群を gh stack link で連結し、マージ済み下位 PR を飛ばしてオープン PR 間の Depends on を整備すること", () => {
    const initial = createTwoLayerOpenStackState();
    initial.prs["201"].state = "MERGED";
    initial.prs["203"] = {
      number: 203,
      title: "feat: layer 3",
      state: "OPEN",
      body: "Refs #192\n\nLayer 3 summary.",
      baseRefName: "feat/layer-2",
      headRefName: "feat/layer-3",
      mergeable: "MERGEABLE",
      mergeStateStatus: "CLEAN",
      statusCheckRollup: [],
      url: "https://example.com/pull/203",
    };
    const sandbox = createSandbox(initial);

    const res = sandbox.runHelper([
      "link",
      "201",
      "202",
      "203",
      "--open",
      "--depends-on",
      "190",
      "--issue",
      "192",
    ]);

    expect(res.status).toBe(0);
    expect(res.stdout).toContain("#202 -> #203");
    const updated = sandbox.readState();
    expect(updated.prs["202"].body).toBe("Depends on #190\n\nRefs #192\n\nLayer 2 summary.");
    expect(updated.prs["203"].body).toBe("Depends on #202\n\nRefs #192\n\nLayer 3 summary.");
  });

  it("sync 実行時に未追跡スタックを自動 checkout し、BEHIND が残る場合は追加で gh stack rebase と gh stack push を実行して CLEAN 化すること", () => {
    const initial = createTwoLayerOpenStackState();
    initial.localStackTracked = false;
    initial.prs["202"].mergeStateStatus = "BEHIND";
    initial.afterRebaseMergeStateStatus = "CLEAN";
    const sandbox = createSandbox(initial);

    const res = sandbox.runHelper(["sync", "202", "--prune"]);

    expect(res.status).toBe(0);
    expect(sandbox.readState().prs["202"].mergeStateStatus).toBe("CLEAN");

    const stackCalls = sandbox
      .readGhCalls()
      .filter((c) => c.args[0] === "stack" && c.args[1] !== "--version" && c.args[1] !== "view")
      .map((c) => c.args.join(" "));
    expect(stackCalls).toEqual([
      "stack checkout 202",
      "stack sync --accept-base-change --remote origin --prune",
      "stack rebase --accept-base-change --remote origin",
      "stack push --remote origin",
    ]);
  });

  it("sync 実行中にリベース競合 (exit code 3) が発生した場合、終了コード 3 と競合解消手順を出力して安全に停止すること", () => {
    const initial = createTwoLayerOpenStackState();
    initial.syncExitCode = 3;
    const sandbox = createSandbox(initial);

    const res = sandbox.runHelper(["sync"]);

    expect(res.status).toBe(3);
    expect(res.stderr).toContain("Rebase conflict detected");
    expect(res.stderr).toContain("gh stack rebase --continue");
  });

  it("status --json 実行時に CI ロールアップ判定 (PASS / PENDING / FAIL) と下からのマージ順配列を JSON で出力すること", () => {
    const initial = createTwoLayerOpenStackState();
    initial.prs["201"].statusCheckRollup = [{ status: "IN_PROGRESS", conclusion: "" }];
    initial.prs["202"].statusCheckRollup = [{ status: "COMPLETED", conclusion: "FAILURE" }];
    const sandbox = createSandbox(initial);

    const res = sandbox.runHelper(["status", "--json"]);

    expect(res.status).toBe(0);
    const parsed = JSON.parse(res.stdout);
    expect(parsed.mergeOrder).toEqual([201, 202]);
    expect(parsed.layers[0].ciStatus).toBe("PENDING");
    expect(parsed.layers[1].ciStatus).toBe("FAIL");
  });
});
