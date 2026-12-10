// #1378 — Scacchissimi: la forma di una richiesta del gioco al cancello (src/shared/scacchissimi.js), chi può farla,
// l'elenco dei modelli nel menu del gioco e la stima di una mossa. Senza Electron.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'stimaCosto.js'));
require(join(ROOT, 'src', 'shared', 'scacchissimi.js'));

const S = globalThis.SN_SCACCHISSIMI;
const A = globalThis.SN_CONST.ACTIONS;

test('una mossa vuole il modello sfidato; l’aiuto può lasciarlo a Filo', () => {
  const base = { sistema: 'regole', utente: 'stato' };
  assert.deepEqual(S.richiestaValida({ tipo: 'mossa', modello: ' deepseek-flash ', ...base }),
    { ok: true, richiesta: { tipo: 'mossa', modello: 'deepseek-flash', ...base } });
  assert.deepEqual(S.richiestaValida({ tipo: 'aiuto', ...base }).richiesta.modello, '');
  assert.match(S.richiestaValida({ tipo: 'mossa', ...base }).errore, /Manca il modello/);
  assert.match(S.richiestaValida({ tipo: 'mossa', modello: 7, ...base }).errore, /Manca il modello/);
  assert.match(S.richiestaValida({ tipo: 'mossa', modello: 'x'.repeat(S.TETTI.modello + 1), ...base }).errore, /troppo lungo/);
  assert.match(S.richiestaValida({ tipo: 'altro', ...base }).errore, /non riconosciuta/);
  assert.match(S.richiestaValida({ tipo: 'aiuto', sistema: 's', utente: '   ' }).errore, /vuota/);
  assert.equal(S.richiestaValida(null).ok, false);
});

test('oltre i tetti il rifiuto dice il numero, mai un taglio', () => {
  const lunga = 'x'.repeat(S.TETTI.utente + 1);
  const r = S.richiestaValida({ tipo: 'aiuto', sistema: 's', utente: lunga });
  assert.equal(r.ok, false);
  assert.match(r.errore, new RegExp(`${lunga.length} caratteri, il massimo è ${S.TETTI.utente}`));
  assert.equal(S.richiestaValida({ tipo: 'aiuto', sistema: 'y'.repeat(S.TETTI.sistema + 1), utente: 'u' }).ok, false);
  // Il prompt vero del gioco (sui 10.000 caratteri) sta largo sotto il tetto.
  assert.ok(S.TETTI.sistema >= 30000);
});

test('i messaggi per il cancello: le regole come sistema, lo stato come domanda', () => {
  assert.deepEqual(S.messaggi({ sistema: 'regole', utente: 'stato' }), [
    { role: 'system', content: 'regole' }, { role: 'user', content: 'stato' },
  ]);
  assert.deepEqual(S.messaggi({ sistema: '  ', utente: 'stato' }), [{ role: 'user', content: 'stato' }]);
});

test('solo la pagina del gioco spende a nome di chi gioca', () => {
  assert.equal(S.dalGioco('filo://scacchissimi/scacchissimi.html'), true);
  assert.equal(S.dalGioco('filo://scacchissimi'), true);
  assert.equal(S.dalGioco('filo://SCACCHISSIMI/'), true);
  for (const o of ['filo://scacchissimi-finto/x.html', 'filo://decks/decks.html', 'https://scacchissimi/', '', null]) {
    assert.equal(S.dalGioco(o), false, String(o));
  }
});

test('il menu del gioco: i modelli di Filo, quello di partenza per primo e detto, i primi in evidenza', () => {
  const registro = ['a', 'b', 'c', 'd', 'e', 'f'].map((r) => ({ ref: r, nome: r.toUpperCase(), modello: `x/${r}`, fornitore: 'openrouter' }));
  const menu = S.elencoDelMenu(registro, { ref: 'd', nome: 'D' });
  assert.deepEqual(menu.map((m) => m.id), ['d', 'a', 'b', 'c', 'e', 'f']);
  assert.equal(menu[0].note, 'quello scelto in Filo per Scacchissimi');
  assert.ok(menu.slice(1).every((m) => m.note === ''));
  assert.deepEqual(menu.map((m) => m.featured), [true, true, true, true, false, false]);
  assert.deepEqual({ name: menu[0].name, maker: menu[0].maker, modello: menu[0].modello, fornitore: menu[0].fornitore },
    { name: 'D', maker: 'x/d', modello: 'x/d', fornitore: 'openrouter' });
  // Una partenza che il registro non ha (un modello di passaggio) non sposta niente e non si dice.
  assert.deepEqual(S.elencoDelMenu(registro, { ref: 'zz' }).map((m) => m.id), ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.equal(S.elencoDelMenu(registro, null)[0].note, '');
  assert.deepEqual(S.elencoDelMenu(null, null), []);
  assert.deepEqual(S.elencoDelMenu([{ ref: '' }, null, { nome: 'senza ref' }], null), []);
});

test('la stima del gioco è per mossa, con le regole e lo stato della partita come contesto', () => {
  const E = globalThis.SN_STIMA_COSTO;
  assert.deepEqual(E.funzione(A.SCACCHISSIMI).unita, { s: 'mossa', p: 'mosse' });
  const t = E.tokenTipici(A.SCACCHISSIMI, {});
  assert.ok(t.prompt >= 5000 && t.completion >= 1000, JSON.stringify(t));
  const s = E.stima(A.SCACCHISSIMI, { provider: 'openrouter', model: 'x/y' }, {
    modo: 'dollari', listino: { 'x/y': { prompt: 0.04e-6, completion: 0.2e-6 } }, registro: {},
  });
  assert.equal(s.ok, true);
  assert.match(s.perUso, /per mossa$/);
});
