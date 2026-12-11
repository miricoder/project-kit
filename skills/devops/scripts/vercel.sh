#!/usr/bin/env bash
# Project Kit · Vercel deploy target (used by /devops and /launch).
#
# Runs on the owner's own computer, where `vercel login` holds the credentials. No token is
# written to a repository, a file in the project, or passed to Claude. After `setup`, the
# Vercel project is connected to the GitHub repository, so every push to the chosen branch
# deploys production by itself and Claude only has to push and verify.
#
#   vercel.sh setup  --project <name> --branch <git-branch> [--scope <team>] [--node 22]
#   vercel.sh deploy [--preview]          # manual deploy of the working tree (prints the URL last)
#   vercel.sh status --project <name>     # recent deployments
#   vercel.sh rollback                    # point production back at the previous deployment
#   vercel.sh promote <deployment-url>    # restore a given deployment to production
#
# Run from the project directory (for an app inside a monorepo, its folder, e.g. apps/north).
# VERCEL_DRY_RUN=1 prints the commands instead of running them. VERCEL_CLI overrides the
# pinned CLI (default: npx --yes vercel@68.0.0).
set -euo pipefail

read -r -a CLI <<< "${VERCEL_CLI:-npx --yes vercel@68.0.0}"
fail() { echo "vercel.sh: $*" >&2; exit 1; }
run() {
  if [[ -n "${VERCEL_DRY_RUN:-}" ]]; then printf '+'; printf ' %q' "$@"; printf '\n'; else "$@"; fi
}
need_node() {
  local major
  major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
  [[ "$major" -ge 20 ]] || fail "Node ${major} found; the Vercel CLI needs Node 20 or newer (with nvm: nvm install 22 && nvm alias default 22)"
}
usage() { sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'; exit "${1:-0}"; }

cmd="${1:-}"; [[ -n "$cmd" ]] || usage 1; shift
project="" branch="" scope="" node_major="22" preview=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --project) project="${2:-}"; shift 2 ;;
    --branch)  branch="${2:-}"; shift 2 ;;
    --scope)   scope="${2:-}"; shift 2 ;;
    --node)    node_major="${2:-}"; shift 2 ;;
    --preview) preview=1; shift ;;
    -h|--help) usage 0 ;;
    *) break ;;
  esac
done
scope_args=(); [[ -n "$scope" ]] && scope_args=(--scope "$scope")

case "$cmd" in
  setup)
    [[ -n "$project" ]] || fail "setup needs --project <name>"
    [[ -n "$branch" ]] || fail "setup needs --branch <git-branch> (the branch whose pushes deploy production)"
    [[ "$project" =~ ^[a-z0-9][a-z0-9._-]{0,99}$ ]] || fail "project name must be lowercase letters, digits, '.', '_' or '-'"
    [[ "$node_major" =~ ^[0-9]+$ ]] || fail "--node takes a major version such as 22"
    need_node
    git rev-parse --is-inside-work-tree >/dev/null 2>&1 || fail "run this inside the project's git checkout"
    root=$(git rev-parse --show-prefix); root="${root%/}"; [[ -n "$root" ]] || root="."
    [[ -f vercel.json || -f package.json ]] || fail "no vercel.json or package.json here; run from the app's folder"
    if [[ -z "${VERCEL_DRY_RUN:-}" ]] && ! "${CLI[@]}" whoami >/dev/null 2>&1; then
      fail "not logged in to Vercel; run: ${CLI[*]} login"
    fi
    top=$(git rev-parse --show-toplevel)
    # Link both the app folder and the repository root: with Root Directory set, the CLI must
    # upload from the root and let Vercel descend into the app folder.
    run "${CLI[@]}" link --yes --project "$project" "${scope_args[@]}"
    run "${CLI[@]}" link --yes --project "$project" --cwd "$top" "${scope_args[@]}"
    run "${CLI[@]}" git connect --yes
    run "${CLI[@]}" project update "$project" --root-directory "$root" --git-branch "$branch" --framework other --node-version "${node_major}.x" --yes "${scope_args[@]}"
    echo "Done. Every push to '$branch' now deploys '$project' to production (root directory: $root)."
    echo "Record it in the pipeline with: pk ship -C . config --target vercel --health /"
    ;;
  deploy)
    need_node
    git rev-parse --is-inside-work-tree >/dev/null 2>&1 || fail "run this inside the project's git checkout"
    top=$(git rev-parse --show-toplevel)
    # Upload from the repository root; Vercel applies the project's Root Directory (set by setup).
    if [[ -n "$preview" ]]; then run "${CLI[@]}" deploy --yes --cwd "$top" "${scope_args[@]}"; else run "${CLI[@]}" deploy --prod --yes --cwd "$top" "${scope_args[@]}"; fi
    ;;
  status)
    [[ -n "$project" ]] || fail "status needs --project <name>"
    run "${CLI[@]}" ls "$project" "${scope_args[@]}"
    ;;
  rollback)
    need_node
    run "${CLI[@]}" rollback --yes "${scope_args[@]}"
    ;;
  promote)
    url="${1:-}"; [[ "$url" == https://* ]] || fail "promote needs a deployment URL (https://...)"
    need_node
    run "${CLI[@]}" promote "$url" --yes "${scope_args[@]}"
    ;;
  *) usage 1 ;;
esac
