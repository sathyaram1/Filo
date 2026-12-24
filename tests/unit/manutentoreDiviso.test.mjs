// Il manutentore è diviso in pezzi di scripts/lib (#2492): la riga di comando li riesporta tutti, e i sottocomandi stanno
// in una tabella sola. Un nome esportato da due pezzi `export *` lo scarta in silenzio, e chi lo importa riceve undefined.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileManutentore } from '../helpers/sorgenteManutentore.mjs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const RADICE = resolve(import.meta.dirname, '..', '..');
const [PRINCIPALE, ...PEZZI] = fileManutentore(RADICE);
const M = await import(pathToFileURL(PRINCIPALE).href);
const testo = (f) => readFileSync(f, 'utf8');

test('ogni nome esportato da un pezzo esce da scripts/manutentore.mjs, e da un pezzo solo', async () => {
  assert.deepEqual(PEZZI.map((f) => basename(f, '.mjs').replace('manutentore-', '')).sort(),
    ['argomenti', 'canale', 'comandi', 'contesto', 'novita', 'rapporti']);
  const dove = new Map();
  for (const p of PEZZI) {
    for (const nome of Object.keys(await import(pathToFileURL(p).href))) {
      assert.ok(!dove.has(nome), `${nome} esportato da ${dove.get(nome)} e da ${p}`);
      dove.set(nome, p);
      assert.ok(nome in M, `${nome} di ${p} non esce da scripts/manutentore.mjs`);
    }
  }
});

test('i pezzi non importano la riga di comando, e ognuno sta sotto le 1.000 righe (CLAUDE.md, «Dimensione dei file»)', () => {
  for (const p of PEZZI) assert.doesNotMatch(testo(p), /['"]\.\.\/manutentore\.mjs['"]/, p);
  for (const f of [PRINCIPALE, ...PEZZI]) assert.ok(testo(f).split('\n').length <= 1000, f);
});

test('la riga di comando non nomina nessun sottocomando: uno nuovo tocca solo la tabella', () => {
  const src = testo(PRINCIPALE);
  assert.doesNotMatch(src, /\bcmd\s*===|\bswitch\s*\(|\bcase\s+'/);
  assert.deepEqual([...M.SOTTOCOMANDI], Object.keys(M.COMANDI));
  for (const [nome, c] of Object.entries(M.COMANDI)) {
    assert.ok(typeof c.esegui === 'function' || typeof c.primaDellaChiave === 'function', `${nome}: niente da eseguire`);
    if (c.valida) assert.equal(typeof c.valida([nome]), 'string', `${nome}: valida dà il motivo, o ''`);
  }
});

test('la tabella decide da sola: l\'argomento che manca, il controllo locale, la chiave, poi il server', async (t) => {
  const root = cartellaTemporanea('manutentore-diviso-');
  const [err, out, corpi] = [[], [], []];
  t.mock.method(console, 'error', (x) => err.push(String(x)));
  t.mock.method(console, 'log', (x) => out.push(String(x)));
  // Assegnata e non con t.mock: quel finto si presenta come la fetch vera, e server-vero-in-prova.mjs lo ferma.
  const vera = globalThis.fetch;
  t.after(() => { globalThis.fetch = vera; });
  globalThis.fetch = async (_url, init) => {
    corpi.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ ok: true, parallelismo: 4, parallelismoEffettivo: 3 }), { status: 200 });
  };
  for (const nome of Object.keys(M.COMANDI).filter((k) => M.COMANDI[k].vuoleArg)) {
    err.length = 0;
    assert.equal(await M.main([nome], { root, env: {} }), 1, nome);
    assert.match(err.join('\n'), /^Uso: npm run manutentore/, `${nome}: senza argomento si legge l'uso`);
  }
  err.length = 0;
  assert.equal(await M.main(['ignoto'], { root, env: {} }), 1);
  assert.match(err.join('\n'), /^Uso: /, 'un sottocomando che non c\'è');
  assert.equal(M.controlliLocali('toString', ['toString']), '', 'un nome di Object non è una voce della tabella');
  assert.equal(await M.main(['parallelo', 'tanti'], { root, env: {} }), 1);
  assert.match(err.join('\n'), /RIFIUTATO: parallelo vuole un intero/, 'il comando storto si dice prima della chiave');
  assert.equal(await M.main(['parallelo', '4'], { root, env: {} }), 1);
  assert.match(err.join('\n'), /RIFIUTATO: serve una chiave/);
  assert.equal(corpi.length, 0);
  assert.equal(await M.main(['parallelo', '4', '--ticket', 'biglietto-di-prova'], { root, env: {} }), 0);
  assert.equal(corpi.length, 1);
  assert.equal(corpi[0].op, 'ordine');
  assert.deepEqual(corpi[0].dati, { parallelismo: 4 });
  assert.match(out.join('\n'), /Parallelismo 4: ne valgono 3/);
});

test('pausa togli <voce> manda al server la voce e dice cos\'era; il rifiuto del server si legge (#2560)', async (t) => {
  const root = cartellaTemporanea('manutentore-pausa-');
  const [err, out, corpi] = [[], [], []];
  t.mock.method(console, 'error', (x) => err.push(String(x)));
  t.mock.method(console, 'log', (x) => out.push(String(x)));
  const vera = globalThis.fetch;
  t.after(() => { globalThis.fetch = vera; });
  let risposta = { ok: true, voce: 'serverA', eraFinoMs: Date.parse('2026-11-16T21:41:00Z'), colpi: 3 };
  globalThis.fetch = async (_url, init) => {
    corpi.push(JSON.parse(init.body));
    return new Response(JSON.stringify(risposta), { status: 200 });
  };
  const argv = ['pausa', 'togli', 'serverA', '--ticket', 'biglietto-di-prova'];
  assert.equal(await M.main(argv, { root, env: {} }), 0);
  assert.deepEqual([corpi[0].op, corpi[0].dati], ['pausa.togli', { voce: 'serverA' }]);
  assert.match(out.join('\n'), /Pausa di serverA tolta \(era fino a 2026-11-16T21:41:00\.000Z, fallimenti di fila 3\): riprova al prossimo giro/);
  risposta = { ok: false, reason: 'niente_da_togliere', detail: 'serverA non è in pausa' };
  assert.notEqual(await M.main(argv, { root, env: {} }), 0);
  assert.match(err.join('\n'), /serverA non è in pausa/);
});
