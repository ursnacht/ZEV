#!/usr/bin/env node
/**
 * Stop-Hook: kompiliert die Module mit uncommitteten Änderungen (scripts/verify.mjs, ohne Tests).
 * Schlägt der Build fehl, darf der Agent seinen Zug nicht beenden, sondern bekommt die Fehler zurück.
 *
 * - Ergebnis wird pro Änderungsstand gecacht (.claude/.verify-cache.json), damit ein unveränderter
 *   Stand nicht bei jedem Zug neu gebaut wird.
 * - stop_hook_active: wurde der Agent schon einmal durch diesen Hook fortgesetzt, wird nicht erneut
 *   blockiert (keine Endlosschleife); der Fehler wird dem User dann als Meldung angezeigt.
 */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
const { changedFiles, modulesFor, planFilesOf, verify, format } = await import(pathToFileURL(join(root, 'scripts', 'verify.mjs')).href);

const files = changedFiles();
const modules = modulesFor(files);
if (modules.length === 0) process.exit(0);

// Fingerprint: Diff gegen HEAD + Inhalt der ungetrackten Dateien der betroffenen Module
const hash = createHash('sha256');
hash.update(spawnSync('git', ['diff', 'HEAD'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).stdout ?? '');
for (const f of files) {
  const p = join(root, f);
  if (existsSync(p)) { try { hash.update(f); hash.update(readFileSync(p)); } catch { /* Verzeichnis o.ä. */ } }
}
const fingerprint = hash.digest('hex');
const cacheFile = join(root, '.claude', '.verify-cache.json');
let cache = {};
try { cache = JSON.parse(readFileSync(cacheFile, 'utf8')); } catch { /* kein Cache */ }

if (cache.fingerprint === fingerprint && cache.ok) process.exit(0);

const results = await verify(modules, false, { planFiles: planFilesOf(files) });
const ok = results.every(r => r.ok);
try { writeFileSync(cacheFile, JSON.stringify({ fingerprint, ok, modules, at: new Date().toISOString() })); } catch { /* egal */ }
if (ok) process.exit(0);

const report = format(results);
if (input.stop_hook_active) {
  process.stdout.write(JSON.stringify({ systemMessage: `Build weiterhin rot:\n${report}` }));
  process.exit(0);
}
process.stdout.write(JSON.stringify({
  decision: 'block',
  reason: `Der Build der geänderten Module ist rot. Behebe die Fehler (oder erkläre dem User, warum der Stand bewusst rot bleibt), bevor du den Zug beendest:\n${report}`,
}));
