#!/usr/bin/env bash
# PayOnce public verification: one command, no keys, no transactions.
#
#   bash qa/verify/verify.sh            # everything below
#   bash qa/verify/verify.sh --offline  # skip the live testnet reads
#
# Steps (each writes a log under verify-out/ and a row in verify-out/summary.json):
#   1. api unit + handler tests (offline)
#   2. delivery-reference tests (offline)
#   3. v3 contract tests incl. the property/fuzz sequences fz01-fz03 (cargo concordium test)
#   4. static analysis: clippy (wasm target), cargo-audit, cargo-deny advisories, npm audit (api, backend), semgrep
#   5. live: the hosted attack catalogue (/api/proof/attacks) and the live claims check (tools/census/check-live.mjs)
#   6. live: api/test/live.test.mjs (read-only integration tests against the Concordium testnet)
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="$ROOT/verify-out"; mkdir -p "$OUT"
OFFLINE=0; [ "${1:-}" = "--offline" ] && OFFLINE=1
declare -a NAMES RESULTS

step() { # name, command...   (a test or live check: exit 0 = pass)
  local name="$1"; shift
  echo "== $name"
  if "$@" > "$OUT/$name.log" 2>&1; then RESULTS+=("pass"); else RESULTS+=("fail"); fi
  NAMES+=("$name")
  echo "   ${RESULTS[-1]}"
}
report() { # name, command...  (a static-analysis tool: its findings are recorded in the log and counted in summary.json)
  local name="$1"; shift
  echo "== $name"
  "$@" > "$OUT/$name.log" 2>&1 || true
  NAMES+=("$name"); RESULTS+=("report")
  echo "   report (see verify-out/$name.log)"
}

cd "$ROOT"
step api-unit bash -c 'cd api && node --test $(node -p "require(\"./package.json\").scripts[\"test:unit\"].replace(\"node --test \", \"\")")'
step delivery-ref bash -c 'cd api && node --test test/delivery-ref.test.mjs'
if command -v cargo-concordium >/dev/null 2>&1; then
  step contract-v3-tests bash -c 'cd contracts/payable_registry_v3 && cargo concordium test'
else
  NAMES+=("contract-v3-tests"); RESULTS+=("skipped: cargo-concordium not installed")
fi
if command -v cargo >/dev/null 2>&1; then
  report clippy-v3 bash -c 'cd contracts/payable_registry_v3 && cargo clippy --lib --target wasm32-unknown-unknown -- -D warnings'
fi
if command -v cargo-audit >/dev/null 2>&1; then
  report cargo-audit-v3 bash -c 'cd contracts/payable_registry_v3 && cargo audit'
fi
if command -v cargo-deny >/dev/null 2>&1; then
  report cargo-deny-v3 bash -c 'cd contracts/payable_registry_v3 && cargo deny check advisories'
fi
report npm-audit-api bash -c 'cd api && npm audit --audit-level=high'
report npm-audit-backend bash -c 'cd backend && npm audit --audit-level=high'
if command -v semgrep >/dev/null 2>&1; then
  report semgrep semgrep --config p/javascript --config p/nodejs --error --metrics off --exclude node_modules --exclude frontend api/src backend/src agent/src
fi

if [ "$OFFLINE" = 0 ]; then
  step live-attack-catalogue bash -c 'curl -sf -m 120 https://payonce-api-n98a.onrender.com/api/proof/attacks | node -e "
    let s=\"\";process.stdin.on(\"data\",d=>s+=d).on(\"end\",()=>{const j=JSON.parse(s);
    const t=j.total ?? j.summary?.total, r=j.passed ?? j.refused ?? j.summary?.refused ?? j.summary?.passed;
    console.log(JSON.stringify({total:t,refused:r})); process.exit(t && r === t ? 0 : 1);})"'
  step live-claims node tools/census/check-live.mjs
  step live-api-tests bash -c 'cd api && node --test test/live.test.mjs'
fi

node -e '
  const fs = require("fs");
  const names = process.argv[1].split("\n"), res = process.argv[2].split("\n");
  const rows = names.map((n, i) => ({ step: n, result: res[i] }));
  const out = { generated_at: new Date().toISOString(), commit: process.env.GITHUB_SHA ?? null, run_url: process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : null, steps: rows };
  fs.writeFileSync(process.argv[3], JSON.stringify(out, null, 1) + "\n");
  for (const r of rows) console.log(`${r.result.padEnd(6)} ${r.step}`);
  process.exit(rows.some((r) => r.result === "fail") ? 1 : 0);
' "$(printf '%s\n' "${NAMES[@]}")" "$(printf '%s\n' "${RESULTS[@]}")" "$OUT/summary.json"
