#!/bin/zsh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
AGENT_LABEL="com.dikeshmanandhar.dikeshweb.autopush"
LAUNCH_AGENTS_DIR="$HOME/Library/LaunchAgents"
PLIST_PATH="$LAUNCH_AGENTS_DIR/$AGENT_LABEL.plist"
RUNNER_SCRIPT="$REPO_ROOT/scripts/auto-push-projects.sh"

mkdir -p "$LAUNCH_AGENTS_DIR"
chmod +x "$RUNNER_SCRIPT"

cat > "$PLIST_PATH" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$AGENT_LABEL</string>

  <key>ProgramArguments</key>
  <array>
    <string>/bin/zsh</string>
    <string>$RUNNER_SCRIPT</string>
  </array>

  <key>WorkingDirectory</key>
  <string>$REPO_ROOT</string>

  <key>WatchPaths</key>
  <array>
    <string>$REPO_ROOT/projects</string>
  </array>

  <key>StartInterval</key>
  <integer>30</integer>

  <key>RunAtLoad</key>
  <true/>

  <key>StandardOutPath</key>
  <string>$REPO_ROOT/.auto-push-projects.launchd.out.log</string>

  <key>StandardErrorPath</key>
  <string>$REPO_ROOT/.auto-push-projects.launchd.err.log</string>
</dict>
</plist>
EOF

if launchctl list | grep -q "$AGENT_LABEL"; then
  launchctl unload "$PLIST_PATH" || true
fi

launchctl load "$PLIST_PATH"
echo "Installed and loaded LaunchAgent: $AGENT_LABEL"
echo "Watching: $REPO_ROOT/projects"
echo "Plist: $PLIST_PATH"

