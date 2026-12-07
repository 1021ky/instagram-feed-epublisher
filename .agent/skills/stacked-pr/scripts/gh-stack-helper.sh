#!/usr/bin/env bash
# ==============================================================================
# gh-stack-helper.sh
#
# GitHub 公式 CLI 拡張 `github/gh-stack` を非対話・冪等にラップし、
# Stacked PR の作成・連結・PR 本文メタデータ付与（`Depends on #...` / `Refs #...`）・
# 下位 PR マージ後や `main` 更新時の連鎖リベース＆一括 push（`out-of-date` 解消）・
# マージ順ステータス確認を一貫実行するヘルパースクリプト。
#
# 注意事項:
# - TUI 起動によるハングを防ぐため、`gh stack` は常に非対話フラグと `</dev/null` 付きで呼び出す。
# - GitHub Native Stack 所属 PR に `gh pr edit --base` を渡すと GraphQL エラー
#   (`Cannot change the base branch because the pull request is part of a stack`) が起きるため、
#   メタデータ更新時は `--title` / `--body-file` のみを渡す。
# ==============================================================================

set -euo pipefail

export GH_STACK_NO_UPDATE_NOTIFIER=1
export GH_PAGER=""
export PAGER=cat

print_usage() {
  cat <<'EOF'
Usage:
  gh-stack-helper.sh <subcommand> [options]

Subcommands:
  ensure [--remote <name>]
      Verify git/gh/jq, install github/gh-stack if missing, and configure
      rerere.enabled, remote.pushDefault, and wildcard fetch refspec.

  init <branch> [<branch2>...] [--base <trunk>] [--remote <name>]
      Initialize a new local stack rooted at <trunk> (default: repo default branch).

  add <branch> [--remote <name>]
      Move to the top of the active stack (if needed) and add a new layer branch.

  submit [--open] [--title <title>] [--depends-on <pr-num>] [--issue <issue-num>] [--no-atomic] [--remote <name>]
      Push active stack branches, create/update stacked PRs non-interactively,
      and idempotently prepend `Depends on #<parent>` / `Refs #<issue>` to PR bodies
      (never passing `--base` to `gh pr edit`).

  link <branch-or-pr-1> <branch-or-pr-2> [...] [--base <trunk>] [--open] [--depends-on <pr-num>] [--issue <issue-num>] [--no-atomic] [--remote <name>]
      Link 2+ existing branches or PRs (bottom-to-top) into a GitHub Stack and
      idempotently update PR body dependency headers.

  sync [<stack-or-pr-or-branch>] [--prune] [--no-atomic] [--remote <name>]
      Fetch, fast-forward trunk, run cascading rebase + force-with-lease push,
      and resolve remaining `BEHIND` / `needsRebase` (out-of-date) layers.

  status [<stack-or-pr-or-branch>] [--json] [--remote <name>]
      Print stack layers, mergeStateStatus, CI check rollup, and bottom-to-top merge order.

  help
      Show this help message.
EOF
}

die() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

strip_hash_prefix() {
  local val="${1:-}"
  printf '%s' "${val#\#}"
}

require_clean_worktree() {
  local dirty
  dirty="$(git status --porcelain)"
  if [[ -n "$dirty" ]]; then
    die "Working tree is not clean. Commit or stash changes before running stack operations."
  fi
}

ensure_setup() {
  local remote="${1:-origin}"

  command -v git >/dev/null 2>&1 || die "'git' command not found."
  command -v gh >/dev/null 2>&1 || die "'gh' command not found."
  command -v jq >/dev/null 2>&1 || die "'jq' command not found."

  git rev-parse --is-inside-work-tree >/dev/null 2>&1 || die "Not inside a Git working tree."

  if ! gh stack --version >/dev/null 2>&1; then
    printf 'Installing GitHub CLI extension github/gh-stack...\n' >&2
    gh extension install github/gh-stack </dev/null >&2
    gh stack --version >/dev/null 2>&1 || die "Failed to install github/gh-stack extension."
  fi

  if [[ "$(git config --bool --get rerere.enabled 2>/dev/null || true)" != "true" ]]; then
    git config rerere.enabled true
  fi

  if [[ -z "$(git config --get remote.pushDefault 2>/dev/null || true)" ]]; then
    if git remote get-url "$remote" >/dev/null 2>&1; then
      git config remote.pushDefault "$remote"
    fi
  fi

  if git remote get-url "$remote" >/dev/null 2>&1; then
    local wildcard_refspec="+refs/heads/*:refs/remotes/${remote}/*"
    local current_refspecs
    current_refspecs="$(git config --get-all "remote.${remote}.fetch" 2>/dev/null || true)"
    if ! grep -Fqx "$wildcard_refspec" <<<"$current_refspecs"; then
      git config "remote.${remote}.fetch" "$wildcard_refspec"
    fi
  fi
}

# Compose an idempotent PR body with optional `Depends on #<N>` and `Refs #<M>` headers.
compose_pr_body() {
  local current_body="${1:-}"
  local depends_pr="${2:-}"
  local issue_num="${3:-}"

  local body="${current_body//$'\r'/}"
  local rest="$body"
  local existing_depends=""
  local first_line="${rest%%$'\n'*}"

  if [[ "$first_line" =~ ^Depends\ on\ \#([0-9]+)$ ]]; then
    existing_depends="${BASH_REMATCH[1]}"
    if [[ "$rest" == *$'\n'* ]]; then
      rest="${rest#*$'\n'}"
      while [[ "$rest" == $'\n'* ]]; do
        rest="${rest#$'\n'}"
      done
    else
      rest=""
    fi
  fi

  local effective_depends="$depends_pr"
  if [[ -z "$effective_depends" && -n "$existing_depends" ]]; then
    effective_depends="$existing_depends"
  fi

  local header=""
  if [[ -n "$effective_depends" ]]; then
    header="Depends on #${effective_depends}"
  fi

  if [[ -n "$issue_num" ]]; then
    if ! grep -Eq "(Refs|Closes|Fixes|Part of)[[:space:]]+#${issue_num}([^0-9]|$)" <<<"$body"; then
      if [[ -n "$header" ]]; then
        header="${header}"$'\n'$'\n'"Refs #${issue_num}"
      else
        header="Refs #${issue_num}"
      fi
    fi
  fi

  if [[ -n "$header" && -n "$rest" ]]; then
    printf '%s\n\n%s' "$header" "$rest"
  elif [[ -n "$header" ]]; then
    printf '%s' "$header"
  else
    printf '%s' "$rest"
  fi
}

# Update a PR's body via `--body-file` ONLY when content actually changes (never passes `--base`).
sync_single_pr_body() {
  local pr_num="$1"
  local current_body="$2"
  local depends_pr="$3"
  local issue_num="$4"

  local desired_body
  desired_body="$(compose_pr_body "$current_body" "$depends_pr" "$issue_num")"
  local normalized_current="${current_body//$'\r'/}"

  if [[ "$desired_body" == "$normalized_current" ]]; then
    return 0
  fi

  local tmpfile
  tmpfile="$(mktemp "${TMPDIR:-/tmp}/gh-stack-body.XXXXXX")"
  printf '%s' "$desired_body" >"$tmpfile"
  gh pr edit "$pr_num" --body-file "$tmpfile" </dev/null >/dev/null
  rm -f "$tmpfile"
}

summarize_checks_from_pr_json() {
  local pr_json="$1"
  jq -r '
    (.statusCheckRollup // []) as $checks
    | if ($checks | length) == 0 then
        "NONE"
      elif any($checks[];
        ((.conclusion // "") | ascii_upcase) as $c
        | ((.state // "") | ascii_upcase) as $s
        | ($c == "FAILURE" or $c == "TIMED_OUT" or $c == "CANCELLED" or $c == "ACTION_REQUIRED" or $c == "STARTUP_FAILURE" or $s == "FAILURE" or $s == "ERROR")
      ) then
        "FAIL"
      elif any($checks[];
        ((.status // "") | ascii_upcase) as $st
        | ((.state // "") | ascii_upcase) as $s
        | ((.conclusion // "") == "" and $s != "SUCCESS") or ($st != "" and $st != "COMPLETED") or ($s == "PENDING" or $s == "EXPECTED")
      ) then
        "PENDING"
      else
        "PASS"
      end
  ' <<<"$pr_json"
}

annotate_tracked_stack_prs() {
  local external_depends="$1"
  local issue_num="$2"
  local current_title="$3"

  local stack_json
  stack_json="$(gh stack view --json </dev/null)"

  if [[ -n "$current_title" ]]; then
    local current_pr
    current_pr="$(jq -r '.branches[] | select(.isCurrent == true) | .pr.number // empty' <<<"$stack_json")"
    if [[ -n "$current_pr" ]]; then
      gh pr edit "$current_pr" --title "$current_title" </dev/null >/dev/null
    fi
  fi

  local count
  count="$(jq -r '.branches | length' <<<"$stack_json")"
  local idx=0
  local prev_open_pr=""

  while [[ "$idx" -lt "$count" ]]; do
    local pr_num pr_state
    pr_num="$(jq -r ".branches[$idx].pr.number // empty" <<<"$stack_json")"
    pr_state="$(jq -r ".branches[$idx].pr.state // empty" <<<"$stack_json")"

    if [[ -n "$pr_num" && "$pr_state" == "OPEN" ]]; then
      local target_depends=""
      if [[ -n "$prev_open_pr" ]]; then
        target_depends="$prev_open_pr"
      elif [[ -n "$external_depends" ]]; then
        target_depends="$external_depends"
      fi

      if [[ -n "$target_depends" || -n "$issue_num" ]]; then
        local current_body
        current_body="$(gh pr view "$pr_num" --json body --jq '.body // ""' </dev/null)"
        sync_single_pr_body "$pr_num" "$current_body" "$target_depends" "$issue_num"
      fi
      prev_open_pr="$pr_num"
    fi

    idx=$((idx + 1))
  done
}

build_tracked_status_json() {
  local stack_json
  stack_json="$(gh stack view --json </dev/null)"

  local trunk current_branch count
  trunk="$(jq -r '.trunk // "main"' <<<"$stack_json")"
  current_branch="$(jq -r '.currentBranch // ""' <<<"$stack_json")"
  count="$(jq -r '.branches | length' <<<"$stack_json")"

  local layers_json="[]"
  local merge_order_json="[]"
  local idx=0

  while [[ "$idx" -lt "$count" ]]; do
    local branch_entry branch_name needs_rebase is_merged pr_num
    branch_entry="$(jq -c ".branches[$idx]" <<<"$stack_json")"
    branch_name="$(jq -r '.name' <<<"$branch_entry")"
    needs_rebase="$(jq -r '.needsRebase // false' <<<"$branch_entry")"
    is_merged="$(jq -r '.isMerged // false' <<<"$branch_entry")"
    pr_num="$(jq -r '.pr.number // empty' <<<"$branch_entry")"

    local layer_obj
    if [[ -n "$pr_num" ]]; then
      local pr_json ci_status pr_state
      pr_json="$(gh pr view "$pr_num" --json number,title,state,baseRefName,headRefName,mergeable,mergeStateStatus,statusCheckRollup,url </dev/null)"
      ci_status="$(summarize_checks_from_pr_json "$pr_json")"
      pr_state="$(jq -r '.state' <<<"$pr_json")"

      layer_obj="$(jq -c \
        --argjson position "$((idx + 1))" \
        --arg branch "$branch_name" \
        --argjson needsRebase "$needs_rebase" \
        --arg ciStatus "$ci_status" \
        '{
          position: $position,
          branch: $branch,
          needsRebase: $needsRebase,
          prNumber: .number,
          title: .title,
          state: .state,
          baseRefName: .baseRefName,
          headRefName: .headRefName,
          mergeable: (.mergeable // "UNKNOWN"),
          mergeStateStatus: (.mergeStateStatus // "UNKNOWN"),
          ciStatus: $ciStatus,
          url: .url
        }' <<<"$pr_json")"

      if [[ "$pr_state" == "OPEN" ]]; then
        merge_order_json="$(jq -c --argjson n "$pr_num" '. + [$n]' <<<"$merge_order_json")"
      fi
    else
      layer_obj="$(jq -n -c \
        --argjson position "$((idx + 1))" \
        --arg branch "$branch_name" \
        --argjson needsRebase "$needs_rebase" \
        --argjson isMerged "$is_merged" \
        '{
          position: $position,
          branch: $branch,
          needsRebase: $needsRebase,
          prNumber: null,
          title: null,
          state: (if $isMerged then "MERGED" else "UNSUBMITTED" end),
          baseRefName: null,
          headRefName: $branch,
          mergeable: "N/A",
          mergeStateStatus: "N/A",
          ciStatus: "N/A",
          url: null
        }')"
    fi

    layers_json="$(jq -c --argjson item "$layer_obj" '. + [$item]' <<<"$layers_json")"
    idx=$((idx + 1))
  done

  jq -n \
    --arg trunk "$trunk" \
    --arg currentBranch "$current_branch" \
    --argjson mergeOrder "$merge_order_json" \
    --argjson layers "$layers_json" \
    '{
      trunk: $trunk,
      currentBranch: $currentBranch,
      mergeMethod: "Create a merge commit",
      mergeOrder: $mergeOrder,
      layers: $layers
    }'
}

render_status_markdown() {
  local status_json="$1"
  local trunk merge_order_text
  trunk="$(jq -r '.trunk' <<<"$status_json")"
  merge_order_text="$(jq -r 'if (.mergeOrder | length) == 0 then "(none - no open PRs)" else (.mergeOrder | map("#\(.)") | join(" -> ")) end' <<<"$status_json")"

  printf '### Stack Status (trunk: `%s`)\n\n' "$trunk"
  printf -- '- **Merge Order (bottom -> top, Create a merge commit)**: %s\n\n' "$merge_order_text"
  printf '| Layer | PR | Base <- Head | State | Merge Status | CI | Rebase Needed |\n'
  printf '| :---: | :--- | :--- | :---: | :---: | :---: | :---: |\n'

  jq -r '.layers[] | [
    (.position | tostring),
    (if .prNumber then "#\(.prNumber)" else "(none)" end),
    (if .baseRefName then "`\(.baseRefName)` <- `\(.headRefName)`" else "`\(.branch)`" end),
    .state,
    .mergeStateStatus,
    .ciStatus,
    (if .needsRebase then "YES" else "no" end)
  ] | "| \(.[0]) | \(.[1]) | \(.[2]) | \(.[3]) | \(.[4]) | \(.[5]) | \(.[6]) |"' <<<"$status_json"
}

print_conflict_guidance_and_exit() {
  local source_cmd="$1"
  cat >&2 <<EOF
ERROR: Rebase conflict detected during '${source_cmd}' (exit code 3).
To resolve:
  1. If '${source_cmd}' was 'gh stack sync', run 'gh stack rebase' to reproduce the conflict on the target layer.
  2. Inspect conflicted files with 'git status', resolve conflicts, and stage with 'git add <files>'.
  3. Continue cascading rebase with 'gh stack rebase --continue' (or abort cleanly with 'gh stack rebase --abort').
  4. Re-run: $(basename "$0") sync
EOF
  exit 3
}

cmd_ensure() {
  local remote="origin"
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --remote)
        [[ $# -ge 2 ]] || die "--remote requires a value"
        remote="$2"
        shift 2
        ;;
      *)
        die "Unknown option for ensure: $1"
        ;;
    esac
  done
  ensure_setup "$remote"
  printf 'gh-stack environment is ready (remote: %s).\n' "$remote"
}

cmd_init() {
  local remote="origin"
  local base=""
  local branches=()

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --base|-b)
        [[ $# -ge 2 ]] || die "--base requires a branch name"
        base="$2"
        shift 2
        ;;
      --remote)
        [[ $# -ge 2 ]] || die "--remote requires a value"
        remote="$2"
        shift 2
        ;;
      --*)
        die "Unknown option for init: $1"
        ;;
      *)
        branches+=("$1")
        shift
        ;;
    esac
  done

  [[ ${#branches[@]} -ge 1 ]] || die "init requires at least one branch name (never run bare interactive init)."

  ensure_setup "$remote"
  require_clean_worktree

  local args=()
  if [[ -n "$base" ]]; then
    args+=(--base "$base")
  fi
  args+=("${branches[@]}")

  gh stack init "${args[@]}" </dev/null
}

cmd_add() {
  local remote="origin"
  local branch=""

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --remote)
        [[ $# -ge 2 ]] || die "--remote requires a value"
        remote="$2"
        shift 2
        ;;
      --*)
        die "Unknown option for add: $1"
        ;;
      *)
        [[ -z "$branch" ]] || die "add accepts exactly one branch name"
        branch="$1"
        shift
        ;;
    esac
  done

  [[ -n "$branch" ]] || die "add requires an explicit branch name."

  ensure_setup "$remote"
  require_clean_worktree

  local stack_json
  stack_json="$(gh stack view --json </dev/null)" || die "Current branch is not part of a local stack. Run 'init' or 'sync <pr>' first."

  local is_top
  is_top="$(jq -r 'if (.branches | length) == 0 then "true" else (.branches[-1].isCurrent | tostring) end' <<<"$stack_json")"
  if [[ "$is_top" != "true" ]]; then
    gh stack top </dev/null
  fi

  gh stack add "$branch" </dev/null
}

cmd_submit() {
  local remote="origin"
  local open_flag=0
  local no_atomic_flag=0
  local depends_on=""
  local issue_num=""
  local title=""

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --open)
        open_flag=1
        shift
        ;;
      --no-atomic)
        no_atomic_flag=1
        shift
        ;;
      --depends-on)
        [[ $# -ge 2 ]] || die "--depends-on requires a PR number"
        depends_on="$(strip_hash_prefix "$2")"
        shift 2
        ;;
      --issue)
        [[ $# -ge 2 ]] || die "--issue requires an Issue number"
        issue_num="$(strip_hash_prefix "$2")"
        shift 2
        ;;
      --title)
        [[ $# -ge 2 ]] || die "--title requires a title string"
        title="$2"
        shift 2
        ;;
      --remote)
        [[ $# -ge 2 ]] || die "--remote requires a value"
        remote="$2"
        shift 2
        ;;
      *)
        die "Unknown option for submit: $1"
        ;;
    esac
  done

  ensure_setup "$remote"
  require_clean_worktree

  local submit_args=(--auto --remote "$remote")
  if [[ "$open_flag" -eq 1 ]]; then
    submit_args+=(--open)
  fi
  if [[ "$no_atomic_flag" -eq 1 ]]; then
    submit_args+=(--no-atomic)
  fi

  gh stack submit "${submit_args[@]}" </dev/null
  annotate_tracked_stack_prs "$depends_on" "$issue_num" "$title"

  local status_json
  status_json="$(build_tracked_status_json)"
  render_status_markdown "$status_json"
}

cmd_link() {
  local remote="origin"
  local base=""
  local open_flag=0
  local no_atomic_flag=0
  local depends_on=""
  local issue_num=""
  local targets=()

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --base|-b)
        [[ $# -ge 2 ]] || die "--base requires a branch name"
        base="$2"
        shift 2
        ;;
      --open)
        open_flag=1
        shift
        ;;
      --no-atomic)
        no_atomic_flag=1
        shift
        ;;
      --depends-on)
        [[ $# -ge 2 ]] || die "--depends-on requires a PR number"
        depends_on="$(strip_hash_prefix "$2")"
        shift 2
        ;;
      --issue)
        [[ $# -ge 2 ]] || die "--issue requires an Issue number"
        issue_num="$(strip_hash_prefix "$2")"
        shift 2
        ;;
      --remote)
        [[ $# -ge 2 ]] || die "--remote requires a value"
        remote="$2"
        shift 2
        ;;
      --*)
        die "Unknown option for link: $1"
        ;;
      *)
        targets+=("$1")
        shift
        ;;
    esac
  done

  [[ ${#targets[@]} -ge 2 ]] || die "link requires at least 2 branches or PR numbers (bottom-to-top)."

  ensure_setup "$remote"

  local link_args=(--remote "$remote")
  if [[ -n "$base" ]]; then
    link_args+=(--base "$base")
  fi
  if [[ "$open_flag" -eq 1 ]]; then
    link_args+=(--open)
  fi
  if [[ "$no_atomic_flag" -eq 1 ]]; then
    link_args+=(--no-atomic)
  fi
  link_args+=("${targets[@]}")

  gh stack link "${link_args[@]}" </dev/null

  local prev_open_pr=""
  local merge_order=()
  local rows=()
  local pos=1

  for item in "${targets[@]}"; do
    local pr_json pr_num pr_state pr_body base_ref head_ref merge_status ci_status
    pr_json="$(gh pr view "$item" --json number,title,state,body,baseRefName,headRefName,mergeable,mergeStateStatus,statusCheckRollup,url </dev/null)"
    pr_num="$(jq -r '.number' <<<"$pr_json")"
    pr_state="$(jq -r '.state' <<<"$pr_json")"
    pr_body="$(jq -r '.body // ""' <<<"$pr_json")"
    base_ref="$(jq -r '.baseRefName' <<<"$pr_json")"
    head_ref="$(jq -r '.headRefName' <<<"$pr_json")"
    merge_status="$(jq -r '.mergeStateStatus // "UNKNOWN"' <<<"$pr_json")"
    ci_status="$(summarize_checks_from_pr_json "$pr_json")"

    if [[ "$pr_state" == "OPEN" ]]; then
      local target_depends=""
      if [[ -n "$prev_open_pr" ]]; then
        target_depends="$prev_open_pr"
      elif [[ -n "$depends_on" ]]; then
        target_depends="$depends_on"
      fi

      if [[ -n "$target_depends" || -n "$issue_num" ]]; then
        sync_single_pr_body "$pr_num" "$pr_body" "$target_depends" "$issue_num"
      fi
      prev_open_pr="$pr_num"
      merge_order+=("#${pr_num}")
    fi

    rows+=("| ${pos} | #${pr_num} | \`${base_ref}\` <- \`${head_ref}\` | ${pr_state} | ${merge_status} | ${ci_status} |")
    pos=$((pos + 1))
  done

  local order_str="(none - no open PRs)"
  if [[ ${#merge_order[@]} -gt 0 ]]; then
    order_str="${merge_order[0]}"
    local i=1
    while [[ "$i" -lt ${#merge_order[@]} ]]; do
      order_str="${order_str} -> ${merge_order[$i]}"
      i=$((i + 1))
    done
  fi

  printf '### Linked Stack Status\n\n'
  printf -- '- **Merge Order (bottom -> top, Create a merge commit)**: %s\n\n' "$order_str"
  printf '| Layer | PR | Base <- Head | State | Merge Status | CI |\n'
  printf '| :---: | :--- | :--- | :---: | :---: | :---: |\n'
  for row in "${rows[@]}"; do
    printf '%s\n' "$row"
  done
}

ensure_local_stack_tracking() {
  local target="${1:-}"
  if [[ -n "$target" ]]; then
    gh stack checkout "$target" </dev/null
    return 0
  fi

  if gh stack view --json </dev/null >/dev/null 2>&1; then
    return 0
  fi

  local current_pr
  current_pr="$(gh pr view --json number --jq '.number // empty' </dev/null 2>/dev/null || true)"
  if [[ -n "$current_pr" ]]; then
    gh stack checkout "$current_pr" </dev/null
    return 0
  fi

  die "Current branch is not tracked as a stack. Pass a stack number, PR number, or branch name."
}

cmd_sync() {
  local remote="origin"
  local prune_flag=0
  local no_atomic_flag=0
  local target=""

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --prune)
        prune_flag=1
        shift
        ;;
      --no-atomic)
        no_atomic_flag=1
        shift
        ;;
      --remote)
        [[ $# -ge 2 ]] || die "--remote requires a value"
        remote="$2"
        shift 2
        ;;
      --*)
        die "Unknown option for sync: $1"
        ;;
      *)
        [[ -z "$target" ]] || die "sync accepts at most one target argument"
        target="$1"
        shift
        ;;
    esac
  done

  ensure_setup "$remote"
  require_clean_worktree
  ensure_local_stack_tracking "$target"

  local sync_args=(--accept-base-change --remote "$remote")
  if [[ "$prune_flag" -eq 1 ]]; then
    sync_args+=(--prune)
  fi
  if [[ "$no_atomic_flag" -eq 1 ]]; then
    sync_args+=(--no-atomic)
  fi

  local rc=0
  gh stack sync "${sync_args[@]}" </dev/null || rc=$?
  if [[ "$rc" -eq 3 ]]; then
    print_conflict_guidance_and_exit "gh stack sync"
  elif [[ "$rc" -ne 0 ]]; then
    exit "$rc"
  fi

  # gh stack sync only runs cascade rebase if trunk moved. Check if any layer still needs
  # rebasing (e.g., an intermediate branch was amended or GitHub reports BEHIND on base).
  local status_json
  status_json="$(build_tracked_status_json)"
  local still_out_of_date
  still_out_of_date="$(jq -r '
    any(.layers[];
      .state == "OPEN" and (.needsRebase == true or .mergeStateStatus == "BEHIND")
    ) | tostring
  ' <<<"$status_json")"

  if [[ "$still_out_of_date" == "true" ]]; then
    printf 'Detected remaining out-of-date (BEHIND / needsRebase) layer(s); running cascading rebase + push...\n' >&2
    rc=0
    gh stack rebase --accept-base-change --remote "$remote" </dev/null || rc=$?
    if [[ "$rc" -eq 3 ]]; then
      print_conflict_guidance_and_exit "gh stack rebase"
    elif [[ "$rc" -ne 0 ]]; then
      exit "$rc"
    fi

    local push_args=(--remote "$remote")
    if [[ "$no_atomic_flag" -eq 1 ]]; then
      push_args+=(--no-atomic)
    fi
    gh stack push "${push_args[@]}" </dev/null
    status_json="$(build_tracked_status_json)"
  fi

  render_status_markdown "$status_json"
}

cmd_status() {
  local remote="origin"
  local json_flag=0
  local target=""

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --json)
        json_flag=1
        shift
        ;;
      --remote)
        [[ $# -ge 2 ]] || die "--remote requires a value"
        remote="$2"
        shift 2
        ;;
      --*)
        die "Unknown option for status: $1"
        ;;
      *)
        [[ -z "$target" ]] || die "status accepts at most one target argument"
        target="$1"
        shift
        ;;
    esac
  done

  ensure_setup "$remote"
  if [[ -n "$target" ]]; then
    require_clean_worktree
  fi
  ensure_local_stack_tracking "$target"

  local status_json
  status_json="$(build_tracked_status_json)"
  if [[ "$json_flag" -eq 1 ]]; then
    printf '%s\n' "$status_json"
  else
    render_status_markdown "$status_json"
  fi
}

main() {
  local subcmd="${1:-help}"
  if [[ $# -gt 0 ]]; then
    shift
  fi

  case "$subcmd" in
    ensure)
      cmd_ensure "$@"
      ;;
    init)
      cmd_init "$@"
      ;;
    add)
      cmd_add "$@"
      ;;
    submit)
      cmd_submit "$@"
      ;;
    link)
      cmd_link "$@"
      ;;
    sync)
      cmd_sync "$@"
      ;;
    status)
      cmd_status "$@"
      ;;
    help|--help|-h)
      print_usage
      ;;
    *)
      die "Unknown subcommand: $subcmd (run with 'help' for usage)"
      ;;
  esac
}

main "$@"
