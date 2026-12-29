#!/bin/zsh
set -u
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "${0:A:h}" || exit 1
export PLAY_DEPS="$PWD/.data/chrome-bench"
export CHROME_CHANNEL=chrome
if ! command -v node >/dev/null || [[ ! -f "$PLAY_DEPS/node_modules/playwright/package.json" ]]; then
  if [[ "${1:-}" == '--check' ]]; then
    echo "Install Node and Playwright to run the automated test."
    exit 1
  fi
  echo "The automated test needs Node and Playwright. Opening the standalone tests in Chrome."
  exec /usr/bin/open -a "Google Chrome" "$PWD/dist/benchmark.html"
fi
if [[ "${1:-}" == '--check' ]]; then
  node --check benchmarks/browser.mjs || exit 1
  node -e "require('node:module').createRequire(process.env.PLAY_DEPS+'/package.json')('playwright').chromium.name()"
  exit $?
fi
mkdir -p "$PWD/Chrome-results" || exit 1
report="$PWD/Chrome-results/desktop-$(date +%Y%m%d-%H%M%S)-$$.json"
echo "G-FORCE  /  Chrome desktop test"
echo "Keep Chrome in the foreground for about two minutes. The test uses a separate temporary profile."
node benchmarks/browser.mjs "$report"
code=$?
if [[ -s "$report" ]]; then
  echo "Report saved to $report"
  if (( code != 0 )); then echo "The benchmark finished with one or more targets unmet or unverified."; fi
  /usr/bin/open -R "$report"
else
  echo "The automated test stopped before it could save a report."
  echo "For the manual test, open dist/benchmark.html in Chrome and select Desktop."
fi
exit $code
