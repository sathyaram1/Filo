// Sentinella: quanto è grande la suite si dichiara solo in CLAUDE.md e README.md, e col numero vero
// (spec e casi). I documenti si cercano in tutto il repo, non in un elenco: uno rimasto fuori
// dichiarava una suite più grande di un sesto (#1324). Chi stima la durata parte da quel numero.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT, nelRepo, specDellaSuite, casiScritti } from '../helpers/suite.mjs';

const leggi = (f) => readFileSync(resolve(ROOT, f), 'utf8');

const DICHIARANO = new Set(['CLAUDE.md', 'README.md']);
const MISURE_VECCHIE = /~100 spec|~25 min|~465 volte|~11 min/;
// Un `test(` in un ciclo registra più casi: il conto statico è un minimo, e il vero (oggi +7%) gli sta sopra.
const CICLI = 1.15;

// I documenti: .md e .txt ovunque, più la configurazione dei test e gli script che ne parlano.
// Fuori: le dipendenze, le cartelle nascoste dei test e la memoria dei giri, che cita le misure vecchie apposta.
export function eDocumento(f) {
  if (/(^|\/)node_modules\//.test(f) || /^tests\/(\.|verifica\/)/.test(f)) return false;
  return /\.(md|txt)$/.test(f) || f === 'playwright.config.js' || /^scripts\/.*\.(m?js|cjs)$/.test(f);
}

// Una misura in un paragrafo datato è cronaca («il 2026-09-10 la suite era cresciuta a…»), non una dichiarazione.
export function dichiarazioni(file, testo) {
  const out = [];
  for (const paragrafo of String(testo).split(/\n\s*\n/)) {
    if (/\b20\d\d-\d\d-\d\d\b/.test(paragrafo)) continue;
    for (const m of paragrafo.matchAll(/~\s*(\d[\d.,]*)\s+(spec|casi)\b/g)) {
      out.push({ file, testo: m[0], tipo: m[2], numero: Number(m[1].replace(/[.,]/g, '')) });
    }
  }
  return out;
}

// Spec: entro il 5% dai file che il raccoglitore prende. Casi: fra il conto statico e il suo margine dei cicli.
export function sbagliate(dich, { spec, casiStatici }) {
  return dich.filter((d) => (d.tipo === 'spec'
    ? Math.abs(spec - d.numero) / spec >= 0.05
    : d.numero < casiStatici || d.numero > casiStatici * CICLI));
}

let misuraCache;
async function misura() {
  if (!misuraCache) {
    const files = await specDellaSuite();
    misuraCache = { spec: files.length, casiStatici: files.reduce((n, f) => n + casiScritti(leggi(f)), 0) };
  }
  return misuraCache;
}

const tutte = () => nelRepo().filter(eDocumento).flatMap((f) => {
  try { return dichiarazioni(f, leggi(f)); } catch { return []; }
});

test('nessun documento del repo cita più le misure vecchie della suite', () => {
  const vecchie = nelRepo().filter(eDocumento).filter((f) => {
    try { return MISURE_VECCHIE.test(leggi(f)); } catch { return false; }
  });
  assert.deepEqual(vecchie, [], 'citano ancora una misura vecchia: la misura vera della suite sta in CLAUDE.md, § Run / test');
});

test('fuori da CLAUDE.md e README.md nessun documento ridice quanto è grande la suite', () => {
  const ripetute = tutte().filter((d) => !DICHIARANO.has(d.file)).map((d) => `${d.file}: «${d.testo}»`);
  assert.deepEqual(ripetute, [], 'la misura della suite si scrive solo in CLAUDE.md e README.md: qui si rimanda a'
    + ' CLAUDE.md, § Run / test (una misura in un paragrafo con la data è cronaca, e resta)');
});

// Il rosso arriva anche al ramo che aggiunge lo spec che sfora (#1448.5): il messaggio dà il rimedio intero.
test('ogni documento che dichiara quanto è grande la suite dice il numero vero, di spec e di casi', async () => {
  const m = await misura();
  const sb = sbagliate(tutte(), m).map((d) => `${d.file}: «${d.testo}»`);
  assert.deepEqual(sb, [],
    `la suite raccoglie ${m.spec} file di prove (scrivi ~${Math.round(m.spec / 10) * 10} spec) e almeno`
    + ` ${m.casiStatici} casi scritti: il totale vero dei casi è l'ultima riga di \`npx playwright test --list\`.`
    + ' Correggi CLAUDE.md e README.md insieme: chi stima la durata della suite o decide se ripulirla parte da lì');
  for (const doc of DICHIARANO) {
    const tipi = new Set(dichiarazioni(doc, leggi(doc)).map((d) => d.tipo));
    assert.deepEqual([...tipi].sort(), ['casi', 'spec'], `${doc} dichiara spec e casi della suite`);
  }
});

test('un documento nuovo, fuori da ogni elenco, con la misura sbagliata è rosso', () => {
  assert.equal(eDocumento('docs/nuovo-documento.md'), true);
  assert.equal(eDocumento('routines/roles/nuovo.md'), true);
  assert.equal(eDocumento('node_modules/x/README.md'), false);
  assert.equal(eDocumento('tests/verifica/1/giro1-x.md'), false);
  const vero = { spec: 940, casiStatici: 6700 };
  const d = dichiarazioni('docs/nuovo-documento.md', 'La suite ha ~1.100 spec e ~7.800 casi.');
  assert.deepEqual(sbagliate(d, vero).map((x) => x.tipo), ['spec', 'casi']);
});

test('i casi dichiarati si misurano contro il conto vero, coi cicli dentro il margine', () => {
  const vero = { spec: 940, casiStatici: 6700 };
  const casi = (n) => sbagliate(dichiarazioni('README.md', `(~940 spec, ~${n} casi)`), vero).length;
  assert.equal(casi('7.200'), 0, 'il totale vero, sopra il conto statico per i cicli');
  assert.equal(casi('6.350'), 1, 'meno dei casi scritti a mano');
  assert.equal(casi('1.450'), 1);
  assert.equal(casi('8.000'), 1, 'oltre quanto i cicli possono aggiungere');
});

test('una misura in un paragrafo datato è cronaca, non dichiarazione', () => {
  const t = 'È tornata il 2026-09-10: la suite è\ncresciuta a ~390 spec e ~1.600 casi.\n\nOggi ~940 spec.';
  assert.deepEqual(dichiarazioni('docs/x.md', t).map((d) => d.numero), [940]);
});

test('il conto statico dei casi conta i titoli, non i commenti, le stringhe o i ganci', () => {
  const src = [
    "test.describe('gruppo', () => {",
    "  test.beforeEach(async () => {});",
    "  test('uno', async () => {});",
    "  test.skip('due', async () => {});",
    "  test(`tre ${1}`, async () => { test.skip(true, 'motivo'); });",
    "  // test('commentato')",
    "  const s = \"test('in stringa')\";",
    '});',
  ].join('\n');
  assert.equal(casiScritti(src), 3);
});

test('chi legge il README trova il comando dei controlli in locale', () => {
  assert.match(leggi('README.md'), /npm run finish:check/);
  assert.match(leggi('CLAUDE.md'), /npm run finish:check/);
});

test('il documento sull\'integrità del ramo non dichiara più rimossa la regola', () => {
  const t = leggi('docs/ROUTINE-BRANCH-INTEGRITY.md');
  assert.doesNotMatch(t, /è stata \*\*rimossa\*\* da\n`CLAUDE\.md`/);
  assert.match(t, /finish:check/);
});
