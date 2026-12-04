// Code shown in the docs. Every command here was run against the live testnet API on 4 Dec 2026.
import { DEVMO } from './data'

export const API_URL = 'https://payonce-api-n98a.onrender.com'

export const CHECK_PAYEE = [
  { label: 'CLI', code: `# exit 0 match, 1 no match, 2 close match, 3 not possible\nnpx payonce-check-payee ${DEVMO} --name "devmo"` },
  { label: 'JS', code: `import { checkPayee } from 'payonce-check-payee'\n\nconst v = await checkPayee({ payee: '${DEVMO}', name: 'devmo' })\nif (v.verdict !== 'MATCH') throw new Error(v.reasons[0])   // MATCH, CLOSE_MATCH, NO_MATCH, UNVERIFIED` },
  { label: 'HTTP', code: `curl -s "${API_URL}/api/check-payee?payee=${DEVMO}&legal_name=devmo"\n\n# preview before you pay: verdict + node dry runs, nothing signed or sent\ncurl -s "${API_URL}/api/vop/preview?payee=${DEVMO}&name=devmo"` },
  { label: 'MCP config', code: `// .cursor/mcp.json or claude_desktop_config.json\n{ "mcpServers": { "payonce": { "command": "npx", "args": ["-y", "payonce-mcp"] } } }\n\n# or the hosted server (Claude Code)\nclaude mcp add --transport http payonce ${API_URL}/mcp` },
]

export const PQ_VERIFY = [
  { label: 'CLI', code: `npx payonce-pq-verify@0.2.0 receipt --tx 816f9d0cfdd4428cbfd201a8daf09f96233513b7f833137f505e71d80a69074f   # OK (11/11)\nnpx payonce-pq-verify@0.2.0 receipt --tx 816f9d0c… --q-day     # only SHA-256 + PQ rows remain\nnpx payonce-pq-verify@0.2.0 binding ${DEVMO}   # OK (6/6)\nnpx payonce-pq-verify@0.2.0 head     # OK (5/5)\nnpx payonce-pq-verify@0.2.0 ledger   # OK (8/8)` },
  { label: 'MCP config', code: `{ "mcpServers": { "payonce-pq": { "command": "npx", "args": ["-y", "-p", "payonce-pq-verify@0.2.0", "payonce-pq-mcp"] } } }\n\n// tools: verify_pq_receipt, verify_pq_binding, verify_pq_ledger_head, verify_pq_ledger, verify_xchain,\n//        concordium_pq_keygen, concordium_pq_sign_register, concordium_pq_sign_release,\n//        concordium_pq_verify_release, concordium_pq_vault_status` },
]

export const CPQR_INTEGRATE = [
  { label: 'CLI', code: `# 1. a post-quantum release key (secret file, mode 600; keep it out of any repo)\nnpx payonce-pq-verify@0.2.0 cpqr keygen ./owner.cpqr.json --height 10\n\n# 2. register_pq_key parameter (proof of possession with one-time key 0)\nnpx payonce-pq-verify@0.2.0 cpqr register ./owner.cpqr.json --owner <your account>\n\n# 3. after lock: sign a release with the next unused one-time key\nnpx payonce-pq-verify@0.2.0 cpqr sign ./owner.cpqr.json --owner <acct> --lock <id> \\\n  --seller <acct> --payee <acct> --amount <microCCD> --ref <64 hex>\n\n# 4. anyone can check a release, and read the live vault\nnpx payonce-pq-verify@0.2.0 cpqr verify <param_hex>\nnpx payonce-pq-verify@0.2.0 cpqr status` },
  { label: 'JS', code: `import { concordiumPqRelease as cpqr } from 'payonce-pq-verify'   // or 'payonce-pq-verify/cpqr'\n\nconst { secret, public: pub } = cpqr.keygen({ height: 10 })\ncpqr.saveKey('/secure/owner.cpqr.json', secret)\n\nconst reg = cpqr.signRegister({ file: '/secure/owner.cpqr.json', vault: '<13228,0>', owner: OWNER })\n// send concordium_pq_vault.register_pq_key with reg.param_hex from the owner account\n\nconst rel = cpqr.signRelease({ file: '/secure/owner.cpqr.json', vault: '<13228,0>', owner: OWNER,\n  lockId: 0n, seller, payee, amountMicroCcd: 10000n, payableRef, leaf: onChainNextLeaf })\n// send concordium_pq_vault.release with rel.param_hex from any account\n\ncpqr.verifyRelease({ paramHex: rel.param_hex, vault: '<13228,0>', owner: OWNER, root: pub.root,\n  seed: pub.seed, height: pub.height, amountMicroCcd: 10000n, payableRef })   // { ok: true, … }` },
  { label: 'HTTP', code: `curl -s ${API_URL}/api/cpqr/vault       # balance, locks, registered PQ key, next one-time key\ncurl -s ${API_URL}/api/cpqr/attempts    # refused attempts recorded on chain\ncurl -s "${API_URL}/api/cpqr/digest?lock_id=1&seller=<acct>&payee=<acct>"   # the digest a signer signs\ncurl -s -X POST ${API_URL}/api/cpqr/verify -H 'content-type: application/json' \\\n  -d '{"param_hex":"<ReleaseParam hex>"}'` },
  { label: 'MCP config', code: `{ "mcpServers": { "payonce-pq": { "command": "npx", "args": ["-y", "-p", "payonce-pq-verify@0.2.0", "payonce-pq-mcp"] } } }\n\n// then ask your agent: "concordium_pq_vault_status", or\n// concordium_pq_sign_release { key_file, owner, lock_id, seller, payee, amount_micro_ccd, payable_ref }` },
]
