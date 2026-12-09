// #1378 — Scacchissimi: la forma di una richiesta del gioco al cancello (src/shared/scacchissimi.js), chi può farla, e
// la stima di una mossa. Senza Electron.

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

test('una mossa vuole un modello dell’elenco del gioco; l’aiuto può lasciarlo a Filo', () => {
  const base = { sistema: 'regole', utente: 'stato' };
  assert.deepEqual(S.richiestaValida({ tipo: 'mossa', modello: 'z-ai/glm-5.3-flash', ...base }),
    { ok: true, richiesta: { tipo: 'mossa', modello: 'z-ai/glm-5.3-flash', ...base } });
  assert.equal(S.richiestaValida({ tipo: 'aiuto', ...base }).ok, true);
  assert.match(S.richiestaValida({ tipo: 'mossa', ...base }).errore, /Manca il modello/);
  assert.match(S.richiestaValida({ tipo: 'mossa', modello: 'anthropic/claude-opus-5', ...base }).errore, /non è fra quelli/);
  assert.match(S.richiestaValida({ tipo: 'aiuto', modello: 'openai/gpt-5', ...base }).errore, /non è fra quelli/);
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
  // Il prompt vero del gioco sta largo sotto il tetto.
  assert.ok(S.TETTI.sistema > 10000 * 3);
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

test('l’elenco del gioco: id unici, tutti a pesi aperti nel registro della politica', () => {
  const ids = S.MODELLI.map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const m of S.MODELLI) {
    assert.ok(m.nome && m.produttore && m.nota, m.id);
    assert.equal(S.modelloAmmesso(m.id), true);
  }
  assert.equal(S.modelloAmmesso('deepseek/deepseek-v4.1-flash '), false);
});

test('la stima del gioco è per mossa, con le regole e lo stato della partita come contesto', () => {
  const E = globalThis.SN_STIMA_COSTO;
  assert.deepEqual(E.funzione(A.SCACCHISSIMI).unita, { s: 'mossa', p: 'mosse' });
  const t = E.tokenTipici(A.SCACCHISSIMI, {});
  assert.ok(t.prompt >= 5000 && t.completion >= 1000, JSON.stringify(t));
  const s = E.stima(A.SCACCHISSIMI, { provider: 'openrouter', model: 'z-ai/glm-5.3-flash' }, {
    modo: 'dollari', listino: { 'z-ai/glm-5.3-flash': { prompt: 0.042e-6, completion: 0.184e-6 } }, registro: {},
  });
  assert.equal(s.ok, true);
  assert.match(s.perUso, /per mossa$/);
});
