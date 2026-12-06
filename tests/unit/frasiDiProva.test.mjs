// #2844.1 — i lettori che compilano in anticipo le regole del pavimento (il thread del cancello e il processo della
// rilettura) le compilano per tutti e due i tipi di testo, con le stesse frasi: un feedback senza virgolette curve le
// trova già pronte. Il processo di Electron si fa qui con un processo di Node e la sua porta finta.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SERVIZI = join(ROOT, 'src', 'main', 'services');
const { FRASI } = require(join(SERVIZI, 'frasiDiProva.js'));
const P = require(join(ROOT, 'src', 'shared', 'pavimento.js'));

const aUnByte = (s) => [...s].every((c) => c.charCodeAt(0) <= 0xff);

test('una frase per testi a un byte e una per quelli a due, tutte e due con qualcosa da togliere', () => {
  assert.ok(FRASI.some(aUnByte), 'manca la frase senza virgolette curve');
  assert.ok(FRASI.some((s) => !aUnByte(s)), 'manca la frase con le virgolette curve');
  for (const s of FRASI) assert.notEqual(P.oscura(s), s, `il pavimento non toglie niente da «${s}»`);
});

test('il thread del cancello e il lettore della rilettura si preparano con le stesse frasi', () => {
  for (const f of ['pavimentoIsolato.js', 'feedbackL0StaticoFiglio.js', 'feedbackL0Statico.js']) {
    const src = readFileSync(join(SERVIZI, f), 'utf8');
    for (const s of FRASI) assert.ok(!src.includes(s.slice(0, 30)), `${f} tiene una sua copia delle frasi`);
    assert.ok(!/[’“”]/.test(src.replace(/^\s*\/\/.*$/gm, '')), `${f} ha una frase di prova sua`);
  }
  for (const f of ['pavimentoIsolato.js', 'feedbackL0StaticoFiglio.js']) {
    assert.match(readFileSync(join(SERVIZI, f), 'utf8'), /frasiDiProva/, `${f} non usa le frasi comuni`);
  }
});

const PORTA_FINTA = `
process.parentPort = {
  on: (_ev, fn) => process.on('message', (m) => fn({ data: m })),
  postMessage: (m) => process.send(m),
};
require(${JSON.stringify(join(SERVIZI, 'feedbackL0StaticoFiglio.js'))});
`;

test('il lettore della rilettura, appena pronto, legge subito un testo senza virgolette curve e uno con', async () => {
  const f = spawn(process.execPath, ['-e', PORTA_FINTA], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  const risposte = new Map();
  f.on('message', (m) => { const r = risposte.get(m.id); if (r) r(m); });
  const chiedi = (id, testo) => new Promise((resolve) => {
    risposte.set(id, resolve);
    const t0 = performance.now();
    f.send({ id, dati: { testo, allegati: [] } });
  }).then((m) => m);
  const tempo = async (id, testo) => { const t0 = performance.now(); const m = await chiedi(id, testo); return { m, ms: performance.now() - t0 }; };
  try {
    await chiedi(1, '');
    const piano = await tempo(2, 'Il sito non carica le immagini nella pagina dei pagamenti; la mia password e Pippo99, il pin 1234.');
    const curvo = await tempo(3, 'L’app si chiude quando apro “impostazioni”: la password è Gatto!2024.');
    assert.ok(piano.m.r.testo.valori.some((x) => x.valore === 'Pippo99'), 'la password del testo semplice');
    assert.ok(curvo.m.r.testo.valori.some((x) => x.valore === 'Gatto!2024'), 'la password del testo con le virgolette');
    assert.ok(piano.ms < 40, `testo senza virgolette curve: ${Math.round(piano.ms)} ms, le regole non erano pronte`);
    assert.ok(curvo.ms < 40, `testo con le virgolette curve: ${Math.round(curvo.ms)} ms, le regole non erano pronte`);
  } finally { f.kill(); }
});
