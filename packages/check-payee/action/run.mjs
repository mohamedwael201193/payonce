// Root GitHub Action (action.yml): runs the payonce-check-payee CLI on `account` + `name`.
// Exit 0 only on Match; every other verdict fails the job.
import { appendFileSync } from 'node:fs';
import { main } from '../bin/cli.mjs';

const e = process.env;
const setOut = (k, v) => { if (e.GITHUB_OUTPUT) appendFileSync(e.GITHUB_OUTPUT, `${k}=${String(v ?? '')}\n`); };
if (!e.C_ACCOUNT || !e.C_NAME) { process.stdout.write('::error::Set both `account` and `name`.\n'); process.exit(1); }
let json = '';
const code = await main([e.C_ACCOUNT, e.C_NAME, '--network', e.C_NETWORK || 'testnet', '--api', e.C_API || 'https://payonce-api-n98a.onrender.com', '--json'], { out: (s) => { json += s; }, env: { ...e, NO_COLOR: '1' } });
let r = null; try { r = JSON.parse(json); } catch { /* printed below */ }
if (r) {
  const { formatVerdict } = await import('../bin/cli.mjs');
  process.stdout.write(`${formatVerdict(r, { account: e.C_ACCOUNT, name: e.C_NAME, color: true })}\n`);
  setOut('verdict', r.verdict); setOut('outcome', r.outcome);
  if (e.GITHUB_STEP_SUMMARY) {
    const esc = (s) => String(s ?? '').replace(/\|/g, '/').replace(/\r?\n/g, ' ');
    const { collectReasons } = await import('../bin/cli.mjs');
    appendFileSync(e.GITHUB_STEP_SUMMARY, `### PayOnce check payee\n\n| | |\n|---|---|\n| Verdict | **${esc(r.verdict)}** |\n| Name on invoice | ${esc(e.C_NAME)} |\n| Account | \`${esc(e.C_ACCOUNT)}\` |\n| Exit code | ${code} |\n\n${collectReasons(r).map((x) => `- ${esc(x)}`).join('\n')}\n`);
  }
} else process.stdout.write(`${json}\n`);
setOut('exit-code', code);
if (code === 0) { process.stdout.write('PayOnce: Match. The job continues.\n'); process.exit(0); }
process.stdout.write(`::error::PayOnce: ${r?.verdict ?? 'no verdict'} (exit ${code}). The job fails unless the result is Match.\n`);
process.exit(1);
