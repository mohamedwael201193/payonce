// Publish the CI result into status/tests.json + status/tests-badge.json (shields endpoint format).
//   JOB_RESULTS=<toJSON(needs)> node qa/ci/publish-status.mjs <countsdir> <sha> <run_url>
// Green run (every needed job succeeded): the counts parsed from the runners' summaries, green badge.
// Red run: the badge turns red and lists the failed jobs; the last green counts are kept and marked
// as coming from an earlier run (last_green), so a red run never publishes a partial number as current.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { aggregate, badge } from './aggregate-tests.mjs';

export function failedJobs(needs) {
  return Object.entries(needs ?? {}).filter(([, v]) => v?.result === 'failure' || v?.result === 'cancelled').map(([k]) => k).sort();
}

export function redStatus(previous, { sha, runUrl, failed, counts, now }) {
  const base = previous ?? { total: 0, passing: 0, failing: 0, skipped: 0, suites: [] };
  const lastGreen = base.ci_status === 'failure' ? base.last_green ?? null : { commit: base.commit ?? null, run: base.run ?? null, passing: base.passing, total: base.total };
  // The headline numbers always come from the latest run: a red run never shows failing: 0 next to ci_status: failure.
  const head = counts ? { total: counts.total, passing: counts.passing, failing: counts.failing, skipped: counts.skipped, suites: counts.suites } : { failing: Math.max(1, base.failing ?? 0) };
  return {
    ...base,
    ...head,
    commit: sha,
    run: runUrl,
    ci_status: 'failure',
    failed_jobs: failed,
    checked_commit: sha,
    checked_run: runUrl,
    checked_at: now,
    ...(counts ? { red_run_counts: counts } : {}),
    last_green: lastGreen,
  };
}

export const redBadge = (s) => ({ schemaVersion: 1, label: 'tests (CI)', message: `failing (${s.failed_jobs.join(', ')})`, color: 'red' });

if (import.meta.url === `file://${process.argv[1]}`) {
  const [dir, sha = '', runUrl = ''] = process.argv.slice(2);
  const needs = JSON.parse(process.env.JOB_RESULTS || '{}');
  const failed = failedJobs(needs);
  const rows = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8'))) : [];
  const prev = existsSync('status/tests.json') ? JSON.parse(readFileSync('status/tests.json', 'utf8')) : null;
  if (!failed.length) {
    if (!rows.length) { console.error('no counts found'); process.exit(1); }
    const a = aggregate(rows, { commit: sha, run: runUrl, generated_at: new Date().toISOString(), ci_status: 'success', source: 'parsed from the test runners\u2019 own summaries in the CI run above (node --test, vitest, cargo concordium test)' });
    writeFileSync('status/tests.json', JSON.stringify(a, null, 2) + '\n');
    writeFileSync('status/tests-badge.json', JSON.stringify(badge(a)) + '\n');
    console.log(`green: ${a.passing}/${a.total} passing across ${a.suites.length} suites`);
  } else {
    const counts = rows.length ? (({ total, passing, failing, skipped, suites }) => ({ total, passing, failing, skipped, suites }))(aggregate(rows)) : null;
    const s = redStatus(prev, { sha, runUrl, failed, counts, now: new Date().toISOString() });
    writeFileSync('status/tests.json', JSON.stringify(s, null, 2) + '\n');
    writeFileSync('status/tests-badge.json', JSON.stringify(redBadge(s)) + '\n');
    console.log(`red: failed jobs ${failed.join(', ')}`);
  }
}
