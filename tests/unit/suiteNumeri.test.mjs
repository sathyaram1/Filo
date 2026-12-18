// Sentinella: quanto è grande la suite si dichiara solo in tests/suite-misura.json, col numero vero (spec e casi).
// Fuori da una guardia, così chi riallinea la misura non ferma la fusione (#3256); i documenti, cercati in tutto il
// repo e non in un elenco, rimandano lì (uno rimasto fuori dichiarava una suite più grande di un sesto, #1324).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT, nelRepo, specDellaSuite, casiScritti } from '../helpers/suite.mjs';

const leggi = (f) => readFileSync(resolve(ROOT, f), 'utf8');

const MISURA = 'tests/suite-misura.json';
const RIMANDANO = ['CLAUDE.md', 'README.md'];
const MISURE_VECCHIE = /~100 spec|~25 min|~465 volte|~11 min/;
// Un `test(` in un ciclo registra più casi: il conto statico è un minimo, e il totale vero gli sta sopra.
const CICLI = 1.15;

// I documenti: .md e .txt ovunque, più la configurazione dei test e gli script che ne parlano.
// Fuori: le dipendenze, le cartelle nascoste dei test e la memoria dei giri, che cita le misure vecchie apposta.
function eDocumento(f) {
  if (/(^|\/)node_modules\//.test(f) || /^tests\/(\.|verifica\/)/.test(f)) return false;
  return /\.(md|txt)$/.test(f) || f === 'playwright.config.js' || /^scripts\/.*\.(m?js|cjs)$/.test(f);
}

// Una misura in un paragrafo datato è cronaca («il 2026-09-10 la suite era cresciuta a…»), non una dichiarazione.
function dichiarazioni(file, testo) {
  const out = [];
  for (const paragrafo of String(testo).split(/\n\s*\n/)) {
    if (/\b20\d\d-\d\d-\d\d\b/.test(paragrafo)) continue;
    for (const m of paragrafo.matchAll(/~\s*(\d[\d.,]*)\s+(spec|casi)\b/g)) {
      out.push({ file, testo: m[0], tipo: m[2], numero: Number(m[1].replace(/[.,]/g, '')) });
    }
  }
  return out;
}

function dichiarata(json) {
  const m = JSON.parse(json);
  return ['spec', 'casi'].map((tipo) => ({ file: MISURA, testo: `"${tipo}": ${m[tipo]}`, tipo, numero: m[tipo] }));
}

// Spec: entro il 5% dai file che il raccoglitore prende. Casi: fra il conto statico e il suo margine dei cicli.
function sbagliate(dich, { spec, casiStatici }) {
  return dich.filter((d) => !Number.isInteger(d.numero) || (d.tipo === 'spec'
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
  assert.deepEqual(vecchie, [], `citano ancora una misura vecchia: la misura vera della suite sta in ${MISURA}`);
});

test('nessun documento ridice quanto è grande la suite, nemmeno CLAUDE.md e README.md', () => {
  const ripetute = tutte().map((d) => `${d.file}: «${d.testo}»`);
  assert.deepEqual(ripetute, [], `la misura della suite si scrive solo in ${MISURA}: qui si rimanda a quel file`
    + ' (una misura in un paragrafo con la data è cronaca, e resta)');
});

test('CLAUDE.md e README.md rimandano al file della misura', () => {
  for (const doc of RIMANDANO) assert.ok(leggi(doc).includes(MISURA), `${doc} rimanda a ${MISURA}`);
});

// Il rosso arriva anche al ramo che aggiunge lo spec che sfora (#1448.5): il messaggio dà il rimedio intero.
test('il file della misura dice il numero vero della suite, di spec e di casi', async () => {
  const m = await misura();
  const sb = sbagliate(dichiarata(leggi(MISURA)), m).map((d) => d.testo);
  assert.deepEqual(sb, [],
    `la suite raccoglie ${m.spec} file di prove (scrivi "spec": ${Math.round(m.spec / 10) * 10}) e almeno`
    + ` ${m.casiStatici} casi scritti: il totale vero dei casi è l'ultima riga di \`npx playwright test --list\`.`
    + ` Correggi ${MISURA}: chi stima la durata della suite o decide se ripulirla parte da lì`);
});

test('un documento nuovo, fuori da ogni elenco, che dichiara la suite è rosso', () => {
  assert.equal(eDocumento('docs/nuovo-documento.md'), true);
  assert.equal(eDocumento('routines/roles/nuovo.md'), true);
  assert.equal(eDocumento('node_modules/x/README.md'), false);
  assert.equal(eDocumento('tests/verifica/1/giro1-x.md'), false);
  const d = dichiarazioni('docs/nuovo-documento.md', 'La suite ha ~1.100 spec e ~7.800 casi.');
  assert.deepEqual(d.map((x) => x.tipo), ['spec', 'casi']);
  assert.deepEqual(dichiarazioni('CLAUDE.md', 'npm test  # SUITE COMPLETA (~950 spec, ~7.200 casi)').map((x) => x.numero),
    [950, 7200], 'la forma che CLAUDE.md usava prima di #3256 è una dichiarazione');
});

test('i casi dichiarati si misurano contro il conto vero, coi cicli dentro il margine', () => {
  const vero = { spec: 940, casiStatici: 6700 };
  const casi = (n) => sbagliate(dichiarata(`{"spec": 940, "casi": ${n}}`), vero).length;
  assert.equal(casi(7200), 0, 'il totale vero, sopra il conto statico per i cicli');
  assert.equal(casi(6350), 1, 'meno dei casi scritti a mano');
  assert.equal(casi(1450), 1);
  assert.equal(casi(8000), 1, 'oltre quanto i cicli possono aggiungere');
  assert.equal(casi('"7.200"'), 1, 'un numero scritto come testo non vale');
  assert.equal(sbagliate(dichiarata('{"spec": 1100, "casi": 7200}'), vero).length, 1, 'spec oltre il 5%');
  assert.equal(sbagliate(dichiarata('{"casi": 7200}'), vero).length, 1, 'spec mancante');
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
