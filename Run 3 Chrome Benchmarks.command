#!/bin/zsh
set -u
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "${0:A:h}" || exit 1
"./Run Chrome Benchmark.command" --check || exit 1
node --check benchmarks/triple.mjs || exit 1
if [[ "${1:-}" == '--check' ]]; then exit 0; fi
echo 'G-FORCE  /  Three desktop Chrome runs'
echo 'Leave Chrome in front for about six minutes. Each run starts a fresh profile.'
node benchmarks/triple.mjs
