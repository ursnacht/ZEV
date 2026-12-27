#!/usr/bin/env node
/**
 * plan-check.mjs – prüft, ob die als erledigt markierten Phasen eines Umsetzungsplans im Code stehen.
 *
 * Aufruf:
 *   node scripts/plan-check.mjs Specs/Hamburgermenü_Umsetzungsplan.md
 *   node scripts/plan-check.mjs Hamburgermenü          # Kurzform
 *   node scripts/plan-check.mjs --all                  # alle Specs/*_Umsetzungsplan.md
 *   node scripts/plan-check.mjs --all --strict         # [x] ohne Nachweis ist ein Fehler
 *
 * Phasen-Tabelle: Spalten „Status | Phase | Beschreibung | Nachweis“. Die Spalte „Nachweis“ enthält
 * Einträge in Backticks, getrennt durch Leerzeichen, `;` oder `<br>`:
 *   `datei:<pfad>`            Datei oder Verzeichnis existiert
 *   `grep:<pfad>:<regex>`     Regex (JavaScript) kommt in der Datei vor
 *   `fehlt:<pfad>:<regex>`    Regex kommt in der Datei NICHT vor
 *   `test:<pfad>:<text>`      Testname (wörtlich) steht in der Testdatei
 *   `manuell:<text>`          nicht maschinell prüfbar – wird nur angezeigt
 * Pfade relativ zum Repository, `*` und `**` erlaubt. `|` in Regex als `\|` schreiben (Markdown-Tabelle).
 *
 * Exit 1, wenn eine Phase [x] ist, deren Nachweis fehlschlägt (mit --strict auch: [x] ohne Nachweis).
 *
 * In ZEV tragen nur neue Pläne und neue Nachträge die Spalte „Nachweis“ (seit 27.12.2026, docs/Harness.md);
 * ältere Tabellen ohne die Spalte gelten als nicht prüfbar (WARNUNG), nie als Fehler.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { globSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Zerlegt eine Markdown-Tabellenzeile in Zellen; `\|` bleibt als `|` im Zelltext. */
function cells(line) {
  const parts = [];
  let cur = '';
  const body = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  for (let i = 0; i < body.length; i++) {
    if (body[i] === '\\' && body[i + 1] === '|') { cur += '|'; i++; continue; }
    if (body[i] === '|') { parts.push(cur.trim()); cur = ''; continue; }
    cur += body[i];
  }
  parts.push(cur.trim());
  return parts;
}

/** Findet alle Phasen-Tabellen (Kopf mit „Status“ und „Phase“) und liefert deren Zeilen. */
export function parsePlan(text) {
  const lines = text.split(/\r?\n/);
  const phasen = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].trim().startsWith('|')) continue;
    const head = cells(lines[i]).map(c => c.toLowerCase());
    const iStatus = head.indexOf('status');
    const iPhase = head.findIndex(c => c.startsWith('phase'));
    if (iStatus < 0 || iPhase < 0 || !/^\|[\s:|-]+\|?\s*$/.test(lines[i + 1] ?? '')) continue;
    const iNachweis = head.findIndex(c => c.startsWith('nachweis'));
    for (let j = i + 2; j < lines.length && lines[j].trim().startsWith('|'); j++) {
      const c = cells(lines[j]);
      const status = /\[x\]/i.test(c[iStatus]) ? 'x' : /\[\s?\]/.test(c[iStatus]) ? ' ' : null;
      if (status === null) continue;
      // „Nachweis“ als letzte Spalte vom Zeilenende her lesen: ein unmaskiertes `|` in der
      // Beschreibung (z.B. in einer Regex) verschiebt sonst die Spalten
      const zelle = iNachweis < 0 ? '' : iNachweis === head.length - 1 ? c[c.length - 1] : c[iNachweis];
      const nachweis = [...(zelle ?? '').matchAll(/`([^`]+)`/g)].map(m => m[1]);
      phasen.push({ zeile: j + 1, status, phase: c[iPhase], nachweis, hatSpalte: iNachweis >= 0 });
    }
    i += 1;
  }
  return phasen;
}

function dateien(muster) {
  if (/[*?]/.test(muster)) {
    try { return globSync(muster, { cwd: ROOT }).map(f => join(ROOT, f)); } catch { return []; }
  }
  const p = join(ROOT, muster);
  return existsSync(p) ? [p] : [];
}

function lese(pfad) {
  try { return statSync(pfad).isFile() ? readFileSync(pfad, 'utf8') : ''; } catch { return ''; }
}

/** Prüft einen Nachweis-Eintrag. Liefert { ok, manuell, text }. */
export function pruefe(eintrag) {
  const m = /^(datei|grep|fehlt|test|manuell):(.*)$/s.exec(eintrag.trim());
  if (!m) return { ok: false, text: `unbekannter Nachweis „${eintrag}“ (erlaubt: datei, grep, fehlt, test, manuell)` };
  const [, typ, rest] = m;
  if (typ === 'manuell') return { ok: true, manuell: true, text: `manuell: ${rest}` };
  if (typ === 'datei') {
    return dateien(rest).length ? { ok: true, text: `datei ${rest}` } : { ok: false, text: `Datei fehlt: ${rest}` };
  }
  const trenn = rest.indexOf(':');
  if (trenn < 0) return { ok: false, text: `${typ}: erwartet <pfad>:<muster>, erhalten „${rest}“` };
  const pfad = rest.slice(0, trenn);
  const muster = rest.slice(trenn + 1);
  const treffer = dateien(pfad);
  if (!treffer.length) return { ok: false, text: `Datei fehlt: ${pfad}` };
  const inhalt = treffer.map(lese).join('\n');
  if (typ === 'test') {
    return inhalt.includes(muster) ? { ok: true, text: `test „${muster}“` } : { ok: false, text: `Test „${muster}“ nicht in ${pfad}` };
  }
  let re;
  try { re = new RegExp(muster, 'm'); } catch (e) { return { ok: false, text: `ungültige Regex „${muster}“: ${e.message}` }; }
  const gefunden = re.test(inhalt);
  if (typ === 'grep') return gefunden ? { ok: true, text: `grep ${pfad}: ${muster}` } : { ok: false, text: `„${muster}“ nicht gefunden in ${pfad}` };
  return gefunden ? { ok: false, text: `„${muster}“ steht noch in ${pfad}` } : { ok: true, text: `fehlt ${pfad}: ${muster}` };
}

export function checkPlan(datei, { strict = false } = {}) {
  const phasen = parsePlan(readFileSync(datei, 'utf8'));
  const befunde = [];
  for (const p of phasen) {
    const ergebnisse = p.nachweis.map(pruefe);
    const fehler = ergebnisse.filter(e => !e.ok);
    const maschinell = ergebnisse.filter(e => e.ok && !e.manuell);
    let stufe;
    if (p.status === 'x') {
      if (fehler.length) stufe = 'FEHLER';
      else if (!p.nachweis.length) stufe = strict ? 'FEHLER' : 'WARNUNG';
      else stufe = 'OK';
    } else {
      stufe = p.nachweis.length && !fehler.length && maschinell.length ? 'HINWEIS' : 'OFFEN';
    }
    befunde.push({ ...p, stufe, ergebnisse });
  }
  return { datei, phasen: befunde, hatSpalte: phasen.some(p => p.hatSpalte) };
}

export function format({ datei, phasen, hatSpalte }) {
  const rel = datei.startsWith(ROOT) ? datei.slice(ROOT.length + 1).split('\\').join('/') : datei;
  if (!hatSpalte) {
    const erledigt = phasen.filter(p => p.status === 'x').length;
    const fehler = phasen.filter(p => p.stufe === 'FEHLER').length;
    return `${fehler ? 'FEHLER ' : 'WARNUNG'} ${rel}: ${erledigt}/${phasen.length} Phasen [x], keine Spalte „Nachweis“ – nicht prüfbar`;
  }
  const out = [rel];
  for (const p of phasen) {
    const marker = { OK: 'OK     ', FEHLER: 'FEHLER ', WARNUNG: 'WARNUNG', HINWEIS: 'HINWEIS', OFFEN: 'offen  ' }[p.stufe];
    const zusatz = p.stufe === 'WARNUNG' ? ' – [x] ohne Nachweis, nicht prüfbar'
      : p.stufe === 'HINWEIS' ? ' – [ ], aber alle Nachweise erfüllt: schon erledigt?' : '';
    out.push(`  ${marker} [${p.status}] ${p.phase} (Zeile ${p.zeile})${zusatz}`);
    if (p.stufe === 'FEHLER' || p.stufe === 'HINWEIS') {
      for (const e of p.ergebnisse) out.push(`           ${e.ok ? '✓' : '✗'} ${e.text}`);
    }
  }
  return out.join('\n');
}

function planDatei(arg) {
  if (existsSync(arg)) return arg;
  const kurz = join(ROOT, 'Specs', `${arg.replace(/_Umsetzungsplan(\.md)?$/, '')}_Umsetzungsplan.md`);
  if (existsSync(kurz)) return kurz;
  throw new Error(`Umsetzungsplan nicht gefunden: ${arg}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const strict = args.includes('--strict');
  const namen = args.filter(a => !a.startsWith('--'));
  const dateienListe = args.includes('--all')
    ? readdirSync(join(ROOT, 'Specs')).filter(f => f.endsWith('_Umsetzungsplan.md')).map(f => join(ROOT, 'Specs', f))
    : namen.map(planDatei);
  if (!dateienListe.length) {
    console.error('Aufruf: node scripts/plan-check.mjs <Plan|Feature-Name> … | --all [--strict]');
    process.exit(2);
  }
  let fehler = 0;
  for (const d of dateienListe) {
    const r = checkPlan(d, { strict });
    fehler += r.phasen.filter(p => p.stufe === 'FEHLER').length;
    console.log(format(r));
  }
  console.log(fehler ? `\nplan-check: ${fehler} Phase(n) als erledigt markiert, aber nicht nachweisbar.` : '\nplan-check: OK');
  process.exit(fehler ? 1 : 0);
}
