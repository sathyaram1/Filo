// #3063 — tutti i commenti di un video di YouTube: pagine e risposte seguite coi gettoni, nell'ordine del sito, coi
// rifiuti ritentati e quello che manca detto. Le risposte sono finte (tests/helpers/youtubeCommenti.mjs).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { youtubeCoiCommenti, tantiCommenti } from '../helpers/youtubeCommenti.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const Y = require(join(ROOT, 'src', 'main', 'services', 'commentiYoutube.js'));

function rete(sito, { prima = null } = {}) {
  const viste = [];
  const scarica = async (url, { metodo = 'GET', corpo = '', anonima = false } = {}) => {
    const c = corpo ? JSON.parse(corpo) : null;
    viste.push({ url, metodo, corpo: c, anonima });
    const no = prima && prima({ url, metodo, corpo: c, n: viste.length });
    if (no) return no;
    if (metodo === 'GET') return { ok: true, stato: 200, testo: sito.html };
    const d = sito.rispondi(c);
    return d ? { ok: true, stato: 200, testo: JSON.stringify(d) } : { ok: false, stato: 400, testo: '' };
  };
  return { scarica, viste };
}

for (const vecchio of [false, true]) {
  test(`uno Short da 1.731 commenti arriva intero, risposte sotto il loro commento (${vecchio ? 'formato vecchio' : 'formato nuovo'})`, async () => {
    const commenti = tantiCommenti(1442);
    commenti[0].risposte = Array.from({ length: 1731 - 1442 - 288 }, (_, i) => ({ id: `x${i}`, autore: '@x', testo: `sotto il primo ${i}` }));
    const sito = youtubeCoiCommenti(commenti, { vecchio });
    assert.equal(sito.conto, 1731);
    const { scarica, viste } = rete(sito);
    const visti = [];
    const r = await Y.raccogli(scarica, 'shortVideo1', { anonima: true, avanzamento: (n, t) => visti.push([n, t]) });
    assert.equal(r.commenti.length, 1731);
    assert.equal(r.completo, true);
    assert.equal(r.motivo, '');
    assert.equal(r.totale, '1.731 commenti');
    assert.equal(r.titolo, 'Il pane in un minuto');
    assert.deepEqual(r.commenti[5], { autore: '@persona4', testo: 'Commento numero 4 sul pane fatto in casa', voti: '28', quando: '1 giorno fa', risposta: false });
    assert.equal(r.commenti[1].testo, 'sotto il primo 0');
    assert.equal(r.commenti[1].risposta, true);
    const i = r.commenti.findIndex((c) => c.testo === 'Risposta al numero 1440');
    assert.equal(r.commenti[i - 1].testo, 'Commento numero 1440 sul pane fatto in casa');
    assert.deepEqual(visti.at(-1), [1731, '1.731 commenti']);
    assert.ok(viste.every((v) => v.anonima), 'senza accessi ogni richiesta lo dice');
    assert.ok(!viste.some((v) => v.corpo && v.corpo.continuation === 'ordine'), 'il gettone di «Più recenti» non è il seguito');
    assert.match(viste[1].url, /\/youtubei\/v1\/next\?.*key=KEY123/);
    assert.equal(viste[1].corpo.context.client.clientVersion, '2.20261201.00.00');
  });
}

test('se la pagina non porta il gettone dei commenti lo si chiede col video', async () => {
  const { scarica } = rete(youtubeCoiCommenti(tantiCommenti(30), { senzaInizio: true }));
  assert.equal((await Y.raccogli(scarica, 'shortVideo1')).commenti.length, 36);
});

test('troppe richieste: si ritenta e non manca niente', async () => {
  const rifiutate = new Set();
  const { scarica } = rete(youtubeCoiCommenti(tantiCommenti(100)), { prima: ({ corpo }) => {
    const t = corpo && corpo.continuation;
    if (!t || rifiutate.has(t)) return null;
    rifiutate.add(t);
    return { ok: false, stato: 429, testo: '' };
  } });
  const r = await Y.raccogli(scarica, 'shortVideo1', { attesa: 1 });
  assert.equal(r.commenti.length, 120);
  assert.equal(r.completo, true);
});

test('una pagina che non arriva, il tetto e lo stop si dicono', async () => {
  const sito = youtubeCoiCommenti(tantiCommenti(100));
  const rotta = await Y.raccogli(rete(sito, { prima: ({ corpo }) => (corpo && corpo.continuation === 'p-40' ? { ok: false, stato: 400, testo: '' } : null) }).scarica, 'shortVideo1');
  assert.equal(rotta.commenti.length, 48);
  assert.equal(rotta.completo, false);
  assert.match(rotta.motivo, /non ha consegnato alcune pagine/);

  const tetto = await Y.raccogli(rete(sito).scarica, 'shortVideo1', { massimo: 50 });
  assert.equal(tetto.commenti.length, 50);
  assert.match(tetto.motivo, /fermato a 50 commenti/);

  const ferma = new AbortController();
  const stop = await Y.raccogli(rete(sito).scarica, 'shortVideo1', { segnale: ferma.signal, avanzamento: (n) => { if (n > 20) ferma.abort(); } });
  assert.ok(stop.commenti.length < 120);
  assert.match(stop.motivo, /interrotta/);
});

test('una richiesta che non torna mai non tiene ferma la raccolta oltre il suo tempo', async () => {
  const sito = youtubeCoiCommenti(tantiCommenti(60));
  const { scarica } = rete(sito);
  const inizio = Date.now();
  const r = await Y.raccogli((u, o) => (o.corpo && o.corpo.includes('"p-20"') ? new Promise(() => {}) : scarica(u, o)), 'shortVideo1', { tempo: 300 });
  assert.ok(Date.now() - inizio < 3000);
  assert.equal(r.commenti.length, 24);
  assert.match(r.motivo, /il tempo per raccoglierli è finito/);
});

test('commenti disattivati e YouTube che non risponde sono due errori diversi', async () => {
  const spenti = { html: '<html><body></body></html>', rispondi: () => ({ contents: {} }) };
  assert.match((await Y.raccogli(rete(spenti).scarica, 'shortVideo1')).errore, /sono disattivati/);
  const muto = async () => ({ ok: false, stato: 403, testo: '' });
  assert.match((await Y.raccogli(muto, 'shortVideo1')).errore, /non ha risposto/);
});
