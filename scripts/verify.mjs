#!/usr/bin/env node
/**
 * verify.mjs – einheitliche Build-/Test-Verifikation für Mensch, Agent, Hooks und CI.
 *
 * Aufruf:
 *   node scripts/verify.mjs                 # geänderte Module (git status), nur Kompilieren
 *   node scripts/verify.mjs changed --tests # geänderte Module, inkl. Unit-Tests
 *   node scripts/verify.mjs backend frontend --tests
 *   node scripts/verify.mjs all --tests
 *
 * Module: backend, admin, frontend, ds (design-system), plans (Umsetzungspläne), all, changed
 * Ausgabe: eine Zeile pro Schritt; bei Fehlern nur die relevanten Zeilen. Exit-Code 1 bei Fehler.
 */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_ERROR_LINES = 40;

const args = process.argv.slice(2);
const withTests = args.includes('--tests');
const requested = args.filter(a => !a.startsWith('--'));
const ALL = ['ds', 'backend', 'admin', 'frontend', 'plans'];

function run(cmd, cwd) {
  const res = spawnSync(cmd, {
    cwd: join(ROOT, cwd), shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
  });
  return { ok: res.status === 0, out: `${res.stdout ?? ''}\n${res.stderr ?? ''}` };
}

/** Geänderte Dateien im Arbeitsverzeichnis (staged, unstaged, untracked). */
export function changedFiles() {
  // core.quotePath=false: Pfade mit Umlauten im Klartext statt als Oktal-Escapes
  const res = spawnSync('git', ['-c', 'core.quotePath=false', 'status', '--porcelain', '-uall'], { cwd: ROOT, encoding: 'utf8' });
  return (res.stdout ?? '').split('\n').filter(Boolean)
    .map(l => l.slice(3).replace(/^"|"$/g, '').split(' -> ').pop());
}

/** Ordnet geänderte Dateien den Modulen zu. */
export function modulesFor(files) {
  const mods = new Set();
  for (const f of files) {
    if (f === 'pom.xml') { mods.add('backend'); mods.add('admin'); }
    else if (f.startsWith('backend-service/')) mods.add('backend');
    else if (f.startsWith('admin-service/')) mods.add('admin');
    else if (f.startsWith('design-system/src/') || f === 'design-system/package.json') { mods.add('ds'); mods.add('frontend'); }
    else if (f.startsWith('frontend-service/src/') || /^frontend-service\/(package\.json|angular\.json|tsconfig|eslint\.config)/.test(f)) mods.add('frontend');
    else if (/^Specs\/.+_Umsetzungsplan\.md$/.test(f)) mods.add('plans');
  }
  return ALL.filter(m => mods.has(m));
}

/** Geänderte Umsetzungspläne (für den Schritt „plans“ bei `changed`). */
export function planFilesOf(files) {
  return files.filter(f => /^Specs\/.+_Umsetzungsplan\.md$/.test(f));
}

const STEPS = {
  ds: [{ name: 'design-system build', cwd: 'design-system', cmd: 'npm run build' }],
  backend: [
    { name: 'backend compile', cwd: '.', cmd: 'mvn -q -pl backend-service -am compile' },
    // Architekturregeln und Projekt-Konventionen (ArchUnit, docs/archunit-tests.md) laufen immer mit; in den vollen
    // Unit-Tests sind sie enthalten
    { name: 'backend architektur (ArchUnit)', cwd: '.', withoutTestsOnly: true,
      // Doppelte Anführungszeichen (cmd.exe entfernt einfache nicht); ohne failIfNoSpecifiedTests=false,
      // damit ein Muster, das keine Tests trifft, rot wird statt still grün
      cmd: 'mvn -q -pl backend-service test -Dtest="ArchitectureTest*,ProjektKonventionenTest"' },
    { name: 'backend unit-tests', cwd: '.', cmd: 'mvn -q -pl backend-service test', tests: true },
  ],
  admin: [{ name: 'admin compile', cwd: '.', cmd: 'mvn -q -pl admin-service -am compile' }],
  frontend: [
    { name: 'frontend lint (Konventionen)', cwd: 'frontend-service', cmd: 'npm run lint --silent' },
    { name: 'frontend build', cwd: 'frontend-service', cmd: 'npx ng build --configuration=development' },
    { name: 'frontend unit-tests', cwd: 'frontend-service', cmd: 'npm test -- --watch=false', tests: true },
  ],
  // Umsetzungspläne: [x] nur mit erfülltem Nachweis (scripts/plan-check.mjs), läuft im Prozess. Phasen ohne
  // Nachweis (ältere Pläne) sind nicht prüfbar und bleiben grün.
  plans: [{ name: 'umsetzungspläne (plan-check)', cwd: '.', cmd: 'node scripts/plan-check.mjs', plancheck: true }],
};

async function runPlanCheck(files) {
  const { checkPlan, format: formatPlan } = await import('./plan-check.mjs');
  const { readdirSync } = await import('node:fs');
  const liste = files ?? readdirSync(join(ROOT, 'Specs')).filter(f => f.endsWith('_Umsetzungsplan.md')).map(f => `Specs/${f}`);
  const berichte = liste.map(f => checkPlan(join(ROOT, f)));
  const fehler = berichte.flatMap(b => b.phasen.filter(p => p.stufe === 'FEHLER').length ? [formatPlan(b)] : []);
  return { ok: fehler.length === 0, out: fehler.join('\n'), files: liste };
}

/** Filtert die Ausgabe auf Fehlerzeilen (Maven, TypeScript/Angular, Vitest). */
function errorLines(out) {
  // eslint-disable-next-line no-control-regex
  const lines = out.replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/);
  const isError = l => /\[ERROR\]|ERROR in|error TS\d+|TS\d{4}:|FAIL |×|AssertionError|Tests run:.*(Failures: [1-9]|Errors: [1-9])|BUILD FAILURE/.test(l);
  const isNoise = l => /^\[ERROR\] *$|Re-run Maven|\[Help \d\]|To see the full stack trace|For more information about the errors|After correcting the problems|mvn <args> -rf|See .*surefire-reports|See dump files/.test(l);
  const relevant = [];
  let inArchViolation = false;
  let eslintFile = null;
  lines.forEach((l, i) => {
    // ArchUnit: Regelbeschreibung plus alle Verletzungszeilen bis zum Stacktrace
    if (/Architecture Violation/.test(l)) { inArchViolation = !relevant.includes(l); if (inArchViolation) relevant.push(l); return; }
    if (inArchViolation) { if (/^\s+at |^\[/.test(l)) inArchViolation = false; else if (l.trim()) { relevant.push(l); return; } }
    // ESLint: Dateizeile merken, Fehlerzeilen mit Datei ausgeben
    if (/^[A-Za-z]:\\|^\//.test(l) && /\.(ts|html)$/.test(l.trim())) { eslintFile = l.trim(); return; }
    if (/^\s+\d+:\d+\s+error\s/.test(l)) { relevant.push(`${eslintFile ?? ''}:${l.trim()}`); return; }
    if (!isError(l) || isNoise(l) || relevant.includes(l)) return;
    relevant.push(l);
    // TypeScript/Angular: Dateiposition steht in der Folgezeile
    const position = /TS\d{4}:/.test(l) && lines.slice(i + 1, i + 4).find(n => /\.(ts|html):\d+:\d+/.test(n));
    if (position) relevant.push(position);
  });
  return (relevant.length ? relevant : lines.filter(Boolean).slice(-MAX_ERROR_LINES)).slice(0, MAX_ERROR_LINES);
}

export async function verify(modules, tests, { planFiles = null } = {}) {
  const results = [];
  for (const m of modules) {
    for (const step of STEPS[m]) {
      if (step.tests && !tests) continue;
      if (step.withoutTestsOnly && tests) continue;
      const start = Date.now();
      if (step.plancheck) {
        const r = await runPlanCheck(planFiles);
        const secs = Math.round((Date.now() - start) / 1000);
        const cmd = `node scripts/plan-check.mjs ${r.files.length > 5 ? '--all' : r.files.map(f => `"${f}"`).join(' ')}`;
        results.push({ name: step.name, ok: r.ok, secs, errors: r.out ? r.out.split('\n') : [], cmd, cwd: '.' });
        if (!r.ok) return results;
        continue;
      }
      const { ok, out } = run(step.cmd, step.cwd);
      const secs = Math.round((Date.now() - start) / 1000);
      results.push({ name: step.name, ok, secs, errors: ok ? [] : errorLines(out), cmd: step.cmd, cwd: step.cwd });
      if (!ok) return results; // erster Fehler stoppt, damit die Meldung kurz bleibt
    }
  }
  return results;
}

export function format(results) {
  return results.map(r => r.ok
    ? `OK    ${r.name} (${r.secs}s)`
    : `FAIL  ${r.name} (${r.secs}s) – reproduzieren: cd ${r.cwd} && ${r.cmd}\n${r.errors.map(l => '      ' + l.trim()).join('\n')}`
  ).join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  let modules;
  let planFiles = null; // null = alle Pläne
  if (requested.length === 0 || requested.includes('changed')) {
    const files = changedFiles();
    modules = modulesFor(files);
    planFiles = planFilesOf(files);
  } else if (requested.includes('all')) modules = ALL;
  else modules = ALL.filter(m => requested.includes(m));

  if (modules.length === 0) {
    console.log('verify: keine geänderten Module – nichts zu prüfen.');
    process.exit(0);
  }
  console.log(`verify: ${modules.join(', ')}${withTests ? ' (inkl. Unit-Tests)' : ''}`);
  const results = await verify(modules, withTests, { planFiles });
  console.log(format(results));
  process.exit(results.every(r => r.ok) ? 0 : 1);
}
