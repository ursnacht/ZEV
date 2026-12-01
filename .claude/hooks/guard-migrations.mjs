#!/usr/bin/env node
/**
 * PreToolUse-Hook (Edit|Write|MultiEdit): blockiert Änderungen an Flyway-Migrationen,
 * die bereits committet sind. Flyway prüft Checksums – eine geänderte, schon ausgeführte
 * Migration bricht den nächsten Start. Neue (noch nicht committete) Migrationen sind erlaubt.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';

const MIGRATION = /^backend-service\/src\/main\/resources\/db\/migration\/V\d+__.*\.sql$/;

const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
const filePath = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
if (!filePath) process.exit(0);

// Windows- (C:\...), Git-Bash- (/c/...) und POSIX-Schreibweisen auf C:/... bzw. /... vereinheitlichen
const toPosix = p => p.replace(/\\/g, '/').replace(/^\/([a-zA-Z])\//, (_, d) => `${d}:/`);
const abs = p => toPosix(resolve(toPosix(p)));
const root = abs(process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd());
const file = isAbsolute(toPosix(filePath)) || /^[a-zA-Z]:\//.test(toPosix(filePath))
  ? abs(filePath) : abs(`${root}/${toPosix(filePath)}`);
if (!file.toLowerCase().startsWith(`${root.toLowerCase()}/`)) process.exit(0);
const rel = file.slice(root.length + 1);
if (!MIGRATION.test(rel)) process.exit(0);

const tracked = spawnSync('git', ['cat-file', '-e', `HEAD:${rel}`], { cwd: root }).status === 0;
if (!tracked) process.exit(0);

const existing = spawnSync('git', ['ls-tree', '--name-only', 'HEAD', 'backend-service/src/main/resources/db/migration/'],
  { cwd: root, encoding: 'utf8' }).stdout.split('\n').filter(Boolean);
const next = Math.max(...existing.map(f => Number(/\/V(\d+)__/.exec(f)?.[1] ?? 0))) + 1;

process.stderr.write(
  `Blockiert: ${rel} ist bereits committet und wurde vermutlich schon ausgeführt. ` +
  `Flyway-Checksums würden beim nächsten Start brechen (CLAUDE.md: bereits ausgeführte Migrationen nie ändern). ` +
  `Lege stattdessen eine neue Migration an, z.B. backend-service/src/main/resources/db/migration/V${next}__<beschreibung>.sql.`
);
process.exit(2);
