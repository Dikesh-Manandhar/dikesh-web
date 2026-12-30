# Auto-push `projects/` changes to GitHub (macOS)

This repository includes a local macOS LaunchAgent that watches `projects/`.
When a file in `projects/` changes, it will:

1. `git add projects`
2. `git commit -m "auto: update projects (...)"`
3. `git push origin <current-checked-out-branch>`

## Install

From the repository root:

```bash
chmod +x scripts/install-auto-push-macos.sh scripts/auto-push-projects.sh scripts/uninstall-auto-push-macos.sh
./scripts/install-auto-push-macos.sh
```

## Logs

- Auto-sync logs: `.auto-push-projects.log`
- LaunchAgent stdout: `.auto-push-projects.launchd.out.log`
- LaunchAgent stderr: `.auto-push-projects.launchd.err.log`

## Stop / remove

```bash
./scripts/uninstall-auto-push-macos.sh
```

## Notes

- This runs on your machine, not on GitHub.
- It only tracks the `projects/` directory.
- By default it pushes to remote `origin` and your current checked-out branch.
- You can override with env vars: `AUTO_PUSH_REMOTE` and `AUTO_PUSH_BRANCH`.
- If `git` is present but unusable, install Apple Command Line Tools:

```bash
xcode-select --install
```

