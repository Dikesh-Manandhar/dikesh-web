#!/bin/zsh

set -euo pipefail

AGENT_LABEL="com.dikeshmanandhar.dikeshweb.autopush"
PLIST_PATH="$HOME/Library/LaunchAgents/$AGENT_LABEL.plist"

if launchctl list | grep -q "$AGENT_LABEL"; then
  launchctl unload "$PLIST_PATH" || true
fi

rm -f "$PLIST_PATH"
echo "Uninstalled LaunchAgent: $AGENT_LABEL"

