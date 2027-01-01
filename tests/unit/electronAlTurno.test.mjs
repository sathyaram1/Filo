// Ogni porta da cui le prove aprono Filo fa aspettare il suo turno nel main ad app.evaluate (#2945, #3009): le prove
// passano da tests/helpers/electronAlTurno.mjs, mai da `_electron` di Playwright. Le prove di un giro (tests/verifica)
// le scrive e le svuota chi verifica: restano fuori. La prova nell'app vera: tests/lancio-evaluate-turno.spec.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, sep } from 'node:path';
import { alSuoTurno } from '../helpers/electronAlTurno.mjs';

const RADICE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PORTA = join('tests', 'helpers', 'electronAlTurno.mjs');
// La mappa prova → file (#2502) avvolge il lancio di tutti, senza aprire Filo da sé: la porta passa anche da lei.
const FUORI = [join('tests', 'verifica'), join('scripts', 'lib', 'copertura-prove.mjs'), join('tests', 'unit', 'coperturaProve.test.mjs')];

function sorgenti(dir, out = []) {
  for (const nome of readdirSync(dir)) {
    if (nome.startsWith('.') || nome === 'node_modules') continue;
    const p = join(dir, nome);
    if (FUORI.includes(relative(RADICE, p))) continue;
    if (statSync(p).isDirectory()) sorgenti(p, out);
    else if (/\.(mjs|cjs|js)$/.test(nome)) out.push(p);
  }
  return out;
}

const PW = String.raw`['"](?:@playwright\/test|playwright|playwright-core)['"]`;
const VIETATI = [
  new RegExp(String.raw`import\s*\{[^}]*\b_electron\b[^}]*\}\s*from\s*${PW}`),
  new RegExp(String.raw`\{[^}]*\b_electron\b[^}]*\}\s*=\s*(?:await\s+)?(?:require|import)\s*\(\s*${PW}`),
  new RegExp(String.raw`(?:require|import)\s*\(\s*${PW}\s*\)\s*\)?\s*\.\s*_electron\b`),
];

test('nessuna prova e nessuno strumento apre Filo con _electron di Playwright fuori dalla porta', () => {
  const fuoriPorta = [];
  for (const p of [...sorgenti(join(RADICE, 'tests')), ...sorgenti(join(RADICE, 'scripts'))]) {
    const rel = relative(RADICE, p);
    if (rel === PORTA || p === fileURLToPath(import.meta.url)) continue;
    const src = readFileSync(p, 'utf8');
    if (VIETATI.some((r) => r.test(src))) fuoriPorta.push(rel.split(sep).join('/'));
  }
  assert.deepEqual(fuoriPorta, [],
    'questi file aprono Filo senza far aspettare il turno ad app.evaluate: importa `electron` da tests/helpers/electronAlTurno.mjs');
});

test('la sentinella riconosce le forme con cui si prende _electron', () => {
  for (const riga of [
    "import { _electron as electron } from '@playwright/test';",
    "import { test, _electron } from 'playwright';",
    "const { _electron: electron } = require('playwright-core');",
    "const electron = (await import('@playwright/test'))._electron;",
  ]) assert.ok(VIETATI.some((r) => r.test(riga)), riga);
  assert.ok(!VIETATI.some((r) => r.test("import { electron } from './helpers/electronAlTurno.mjs';")));
  assert.ok(!VIETATI.some((r) => r.test('app.evaluate((_electron, x) => x, 1);')));
});

test('il corpo aspetta il suo turno: il lavoro già in coda nel main finisce prima', async (t) => {
  // Il corpo rinasce dal suo testo, come nel main: vede solo il globale.
  const ordine = globalThis.__ordineDelTurno = [];
  t.after(() => { delete globalThis.__ordineDelTurno; });
  setImmediate(() => ordine.push('lavoro in coda'));
  const r = await alSuoTurno({ nome: 'electron' }, [String((m, a) => { globalThis.__ordineDelTurno.push('prova'); return `${m.nome}:${a}`; }), 7]);
  assert.equal(r, 'electron:7');
  assert.deepEqual(ordine, ['lavoro in coda', 'prova']);
});

test('il corpo gira nel contesto normale dello storage, se Filo ce l\'ha', async (t) => {
  const prima = globalThis.__filoStorage;
  t.after(() => { if (prima === undefined) delete globalThis.__filoStorage; else globalThis.__filoStorage = prima; });
  globalThis.__filoStorage = {
    dentro: false,
    runNormale(f) { this.dentro = true; try { return f(); } finally { this.dentro = false; } },
  };
  assert.equal(await alSuoTurno({}, [String(() => globalThis.__filoStorage.dentro), null]), true);
  delete globalThis.__filoStorage;
  assert.equal(await alSuoTurno({}, [String((_m, a) => a * 2), 21]), 42);
});

test('un performance rimasto undefined dalla prima valutazione di Playwright torna al suo posto', async (t) => {
  const vero = globalThis.performance;
  t.after(() => { globalThis.performance = vero; });
  globalThis.performance = undefined;
  assert.equal(await alSuoTurno({}, [String(() => typeof performance.now()), null]), 'number');
});
