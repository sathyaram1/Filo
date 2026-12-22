// #1378 — Scacchissimi: la forma di una richiesta del gioco al cancello (src/shared/scacchissimi.js), chi può farla,
// l'elenco dei modelli nel menu del gioco e la stima di una mossa. Senza Electron.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

// Il gioco è un modulo a parte: un nome cambiato in Filo e non lì lo lascia fermo in silenzio (#3239).
test('i messaggi e il motivo che il gioco aspetta da Filo esistono', () => {
  require(join(ROOT, 'src', 'shared', 'messages.js'));
  const gioco = (f) => readFileSync(join(ROOT, 'giochi', 'scacchissimi', 'js', f), 'utf8');
  const nomi = [...new Set([...gioco('filo.js').matchAll(/\bMSG\.([A-Z_]+)/g)].map((m) => m[1]))];
  assert.ok(nomi.length >= 5, nomi.join());
  for (const n of nomi) assert.ok(globalThis.SN_MSG.MSG[n], `MSG.${n}`);
  const chiuso = globalThis.SN_STIMA_COSTO.stima(A.SCACCHISSIMI, { provider: 'openrouter', model: 'openai/gpt-5' }, { pagaFilo: true, listino: {}, registro: {} });
  assert.equal(chiuso.ok, false);
  assert.ok(gioco('menu-llm.js').includes(`s.motivo === '${chiuso.motivo}'`), chiuso.motivo);
});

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
  // #1378.1: col campo del gioco vuoto (o che non parte) il primo è quello della chat, e lo dice.
  assert.equal(S.elencoDelMenu(registro, { ref: 'd', daChat: true })[0].note, 'quello della chat di Filo');
});

// #1378.1 — chi aggiunge un gioco legge l'indice dei pattern: indice, scheda e codice dicono lo stesso posto.
test('il posto di un gioco dell’owner: indice dei pattern, scheda e codice dicono lo stesso', async () => {
  const { readFile } = await import('node:fs/promises');
  const { existsSync } = await import('node:fs');
  const SCHEDA = 'patterns/un-gioco-dell-owner-entra-come-pagina-con-un-ponte-al-posto-del-suo-server.md';
  const scheda = await readFile(join(ROOT, SCHEDA), 'utf8');
  const riga = (await readFile(join(ROOT, 'PATTERNS.md'), 'utf8')).split('\n').find((r) => r.includes(SCHEDA));
  assert.ok(riga, 'la scheda ha la sua riga nell’indice');
  for (const testo of [riga, scheda]) {
    assert.match(testo, /`giochi\/<gioco>\/`/);
    assert.doesNotMatch(testo, /src\/pages\/<gioco>/);
  }
  const giochi = require(join(ROOT, 'src', 'main', 'giochi.js'));
  assert.ok(Array.isArray(giochi.SERVITI) && giochi.SERVITI.includes('scacchissimi'));
  assert.match(scheda, /`SERVITI` in `src\/main\/giochi\.js`|`SERVITI` \(`src\/main\/giochi\.js`\)/);
  // Ogni file di Filo che la scheda nomina c'è davvero.
  for (const [, percorso] of scheda.matchAll(/`((?:src|tests)\/[^`<>]+\.m?js)`/g)) {
    assert.ok(existsSync(join(ROOT, percorso)), `la scheda nomina ${percorso}, che non c'è`);
  }
});

// #1378.1 — la carta della home dice se c'è una partita da riprendere: contro chi e quanti turni, dallo stato salvato.
test('il riassunto della partita salvata: contro chi, quanti turni; niente a partita finita', () => {
  const finite = ['WHITE_WIN', 'BLACK_WIN', 'draw'];
  const storia = (n) => Array.from({ length: n }, () => ({}));
  assert.deepEqual(S.riassunto({ mode: 'AI', phase: 'play', turnHistoryStates: storia(4) }, { finite }),
    { avversario: 'l\'AI del gioco', turni: 3 });
  assert.deepEqual(S.riassunto({ mode: 'LLM', model: 'gemma', turnHistoryStates: storia(1) }, { nomi: { gemma: 'Gemma 4' }, finite }),
    { avversario: 'Gemma 4', turni: 0 });
  assert.equal(S.riassunto({ mode: 'LLM', model: 'tolto' }, { finite }).avversario, 'tolto');
  assert.equal(S.riassunto({ mode: 'AI', engineId: 'opus/v003' }, { nomi: { 'opus/v003': 'Opus' }, finite }).avversario, 'Opus');
  assert.equal(S.riassunto({ mode: 'AI', engineId: 'sparito/v1' }, { finite }).avversario, 'un\'AI dell\'arena');
  assert.equal(S.riassunto({ mode: 'local' }, { finite }).avversario, 'un\'altra persona');
  for (const phase of finite) assert.equal(S.riassunto({ mode: 'AI', phase }, { finite }), null, phase);
  assert.equal(S.riassunto({ mode: 'AI', status: 'finished' }, { finite }), null);
  assert.equal(S.riassunto({ mode: 'online' }, { finite }), null);
  assert.equal(S.riassunto(null), null);
  assert.equal(S.riassunto('rotto'), null);
});

test('il main accetta il riassunto solo nella sua forma, e l’ora cambia solo quando cambia la partita', () => {
  assert.deepEqual(S.riassuntoValido({ avversario: ' Gemma ', turni: 3, altro: 'x' }), { ok: true, partita: { avversario: 'Gemma', turni: 3 } });
  assert.deepEqual(S.riassuntoValido(null), { ok: true, partita: null });
  assert.equal(S.riassuntoValido({ avversario: '', turni: 1 }).ok, false);
  assert.equal(S.riassuntoValido('x').ok, false);
  assert.match(S.riassuntoValido({ avversario: 'x'.repeat(S.TETTO_NOME + 1) }).errore, new RegExp(`${S.TETTO_NOME + 1} caratteri`));
  assert.equal(S.riassuntoValido({ avversario: 'A', turni: -2 }).partita.turni, 0);
  assert.equal(S.riassuntoValido({ avversario: 'A', turni: 1.5 }).partita.turni, 0);

  const salvato = { avversario: 'A', turni: 3, aggiornata: 100 };
  // Il gioco appena riaperto risalva la stessa partita: l'ora resta quella dell'ultima mossa.
  assert.deepEqual(S.unisci(salvato, { avversario: 'A', turni: 3 }, 999), salvato);
  assert.deepEqual(S.unisci(salvato, { avversario: 'A', turni: 4 }, 999), { avversario: 'A', turni: 4, aggiornata: 999 });
  assert.deepEqual(S.unisci(null, { avversario: 'B', turni: 0 }, 5), { avversario: 'B', turni: 0, aggiornata: 5 });
  assert.equal(S.unisci(salvato, null, 999), null);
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
