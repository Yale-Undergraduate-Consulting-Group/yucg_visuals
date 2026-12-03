#!/bin/bash
# Installs YUCG Chart Clipboard: after you click "Copy Editable Chart" in the YUCG Data Visualization studio,
# the chart lands on your clipboard as an editable PowerPoint chart. Double-click to install; run uninstall.command to remove.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
APP="$HOME/Library/Application Support/YUCG Chart Clipboard"
PLIST="$HOME/Library/LaunchAgents/org.yucg.chart-clipboard.plist"
mkdir -p "$APP" "$HOME/Library/LaunchAgents"
osacompile -o "$APP/copy-chart.scpt" "$HERE/copy-chart.applescript"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>org.yucg.chart-clipboard</string>
  <key>ProgramArguments</key><array><string>/usr/bin/osascript</string><string>$APP/copy-chart.scpt</string></array>
  <key>WatchPaths</key><array><string>$HOME/Downloads</string></array>
  <key>ThrottleInterval</key><integer>1</integer>
  <key>StandardErrorPath</key><string>$APP/helper.log</string>
</dict></plist>
EOF
launchctl bootout "gui/$(id -u)/org.yucg.chart-clipboard" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Installed YUCG Chart Clipboard."
echo "The first time it runs, macOS asks to let osascript use your Downloads folder and control PowerPoint: click Allow."
