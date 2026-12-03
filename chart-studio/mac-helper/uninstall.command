#!/bin/bash
# Removes YUCG Chart Clipboard.
launchctl bootout "gui/$(id -u)/org.yucg.chart-clipboard" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/org.yucg.chart-clipboard.plist"
rm -rf "$HOME/Library/Application Support/YUCG Chart Clipboard"
echo "Removed YUCG Chart Clipboard."
