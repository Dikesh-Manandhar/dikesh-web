#!/bin/zsh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
PROJECTS_DIR="$REPO_ROOT/projects"
LOG_FILE="$REPO_ROOT/.auto-push-projects.log"
PUSH_REMOTE="${AUTO_PUSH_REMOTE:-origin}"

cd "$REPO_ROOT"

timestamp() {
  date '+%Y-%m-%d %H:%M:%S'
}

log() {
  printf '[%s] %s\n' "$(timestamp)" "$1" >> "$LOG_FILE"
}

if [[ ! -d "$PROJECTS_DIR" ]]; then
  log "Skipped: projects directory not found at $PROJECTS_DIR"
  exit 0
fi

if ! command -v git >/dev/null 2>&1; then
  log "Skipped: git is not available in PATH"
  exit 0
fi

if ! git --version >/dev/null 2>&1; then
  log "Skipped: git is installed but not usable (install Xcode Command Line Tools)"
  exit 0
fi

if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  log "Skipped: not inside a git repository"
  exit 0
fi

TARGET_BRANCH="${AUTO_PUSH_BRANCH:-$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo main)}"

if [[ -n "$(git status --porcelain -- projects)" ]]; then
  git add projects

  if [[ -n "$(git diff --cached --name-only -- projects)" ]]; then
    commit_message="auto: update projects ($(date '+%Y-%m-%d %H:%M:%S'))"
    git commit -m "$commit_message" >/dev/null 2>&1 || {
      log "Skipped: unable to commit staged projects changes"
      exit 0
    }

    if git push "$PUSH_REMOTE" "$TARGET_BRANCH" >/dev/null 2>&1; then
      log "Success: committed and pushed projects changes"
    else
      log "Failed: commit created but push to $PUSH_REMOTE/$TARGET_BRANCH failed"
    fi
  else
    log "Skipped: no staged file changes in projects"
  fi
else
  log "No changes in projects"
fi

