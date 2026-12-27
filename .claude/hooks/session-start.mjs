#!/usr/bin/env node
/**
 * SessionStart-Hook: gibt dem Agenten den Git-Stand mit (Branch, Default-Branch, offene Änderungen)
 * und warnt, wenn nicht auf dem Default-Branch oder einem Feature-Branch gearbeitet wird.
 * Kein Netzwerkzugriff (kein fetch) – liest nur den lokalen Stand.
 */
import { spawnSync } from 'node:child_process';

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const git = (...args) => (spawnSync('git', args, { cwd: root, encoding: 'utf8' }).stdout ?? '').trim();

const branch = git('rev-parse', '--abbrev-ref', 'HEAD') || '(unbekannt)';
const defaultBranch = git('symbolic-ref', '--short', 'refs/remotes/origin/HEAD').replace(/^origin\//, '') || 'main';
const dirty = git('status', '--porcelain').split('\n').filter(Boolean).length;
const aheadBehind = git('rev-list', '--left-right', '--count', `${branch}...origin/${branch}`).split(/\s+/);

const lines = [`Git: Branch \`${branch}\` (Default: \`${defaultBranch}\`), ${dirty} geänderte Datei(en).`];
if (aheadBehind.length === 2 && (aheadBehind[0] !== '0' || aheadBehind[1] !== '0')) {
  lines.push(`Gegenüber origin/${branch}: ${aheadBehind[0]} voraus, ${aheadBehind[1]} zurück (Stand des letzten fetch).`);
}
if (branch === 'HEAD') {
  lines.push('WARNUNG: Detached HEAD – vor Änderungen einen Branch auschecken.');
} else if (branch !== defaultBranch && !/^(feature|fix|bugfix|chore)\//.test(branch)) {
  lines.push(`WARNUNG: \`${branch}\` ist weder der Default-Branch \`${defaultBranch}\` noch ein Feature-Branch. Vor Änderungen beim User nachfragen.`);
}
lines.push('Verifikation: `node scripts/verify.mjs [changed|backend|admin|frontend|ds|plans|all] [--tests]`.');

process.stdout.write(JSON.stringify({
  hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: lines.join('\n') },
}));
