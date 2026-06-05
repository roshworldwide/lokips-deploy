#!/bin/bash
# Double-click this file in Finder to regenerate the Xcode project from
# project.yml — picks up new Swift files I've added (Profile Views, Videos,
# Voice Search, Multi-Account Switcher, Deep Link Router).
#
# After this runs, also uncomment the marked sections in:
#   - LokipsiOS/Stores/AuthStore.swift   (3 `MultiAccountStore.shared` lines + switchTo function)
#   - LokipsiOS/App/LokipsApp.swift      (multiAccountStore @State + .environment + .onOpenURL)
#   - LokipsiOS/App/MainTabView.swift    (3 moreRoute cases, 3 menu items, deep-link observer, routeFromDeepLink fn)
#   - LokipsiOS/Features/More/MoreRoute.swift   (3 enum cases)
#   - LokipsiOS/Features/Search/SearchView.swift (VoiceSearchButton in searchField)
# All revert-points are marked with `// re-enable after \`xcodegen\``.

set -e
cd "$(dirname "$0")"

echo "→ Running xcodegen…"
if ! command -v xcodegen >/dev/null 2>&1; then
  echo "✘ xcodegen is not installed. Install with:  brew install xcodegen"
  exit 1
fi
xcodegen
echo ""
echo "✓ Project regenerated. Now in Xcode → File → Open Recent → LokipsiOS, then Cmd+R."
echo ""
echo "Press any key to close this window…"
read -n 1
