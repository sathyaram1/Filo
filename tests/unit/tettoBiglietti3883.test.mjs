// #3883: il tetto al minuto dei biglietti non chiude la sessione, si aspetta; e il quadro del manutentore dice perché le
// punte dei rami non si sono lette.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ticket, probe, motivoDetto } from '../../scripts/routine-channel.mjs';
import { ATTESA_TETTO_MS, pausaDelBiglietto } from '../../scripts/lib/tetto-biglietti.mjs';
import { rigaRichiesteGithub } from '../../scripts/lib/richieste-github.mjs';

const TETTO = { ok: false, reason: 'rate_limited', detail: 'oltre 6 biglietti al minuto per questa routine: riprova fra 40 s', riprovaFraMs: 40000 };

/** Il server risponde `risposte` in ordine, poi sempre l'ultima. */
function scena(...risposte) {
  const s = { chieste: 0, pause: [], avvisi: [] };
  s.opts = {
    env: {},
    fetchImpl: async () => {
      const body = risposte[Math.min(s.chieste++, risposte.length - 1)];
      return { status: body.reason === 'rate_limited' ? 429 : 200, text: async () => JSON.stringify(body) };
    },
    sleep: async (ms) => { s.pause.push(ms); },
    avvisa: (r) => s.avvisi.push(r),
  };
  return s;
}

test('il biglietto respinto dal tetto si richiede dopo l’attesa detta dal server, e arriva', async () => {
  const s = scena(TETTO, TETTO, { ok: true, work: true, ticket: 'tkt', role: 'verifier' });
  const r = await ticket('parola', s.opts);
  assert.deepEqual([r.outcome, r.ticket, s.chieste], ['work', 'tkt', 3]);
  for (const ms of s.pause) assert.ok(ms > 40000 && ms <= 46000, String(ms));
  assert.match(s.avvisi[0], /richiedo fra 4\d s/);
});

test('anche il sondaggio aspetta il tetto', async () => {
  const s = scena(TETTO, { ok: true, work: true });
  assert.equal((await probe('parola', s.opts)).outcome, 'work');
  assert.equal(s.pause.length, 1);
});

test('un tetto che non passa mai ferma la sessione entro il suo tempo, col motivo del server', async () => {
  const s = scena(TETTO);
  const r = await ticket('parola', s.opts);
  assert.equal(r.outcome, 'fault');
  assert.equal(motivoDetto(r), `rate_limited: ${TETTO.detail}`);
  const fatte = s.pause.reduce((a, b) => a + b, 0);
  assert.ok(s.pause.length >= 4 && fatte <= ATTESA_TETTO_MS, `${s.pause.length} pause, ${fatte} ms`);
});

test('un tetto a vita, o un altro no, non si aspetta', () => {
  assert.equal(pausaDelBiglietto({ ok: false, reason: 'rate_limited' }, ATTESA_TETTO_MS), -1);
  assert.equal(pausaDelBiglietto({ ok: false, reason: 'dead_ticket', riprovaFraMs: 10 }, ATTESA_TETTO_MS), -1);
  assert.equal(pausaDelBiglietto({ ok: true, work: true }, ATTESA_TETTO_MS), -1);
});

test('il quadro del manutentore dice quante punte non si sono lette e il motivo di ognuna', () => {
  const base = { restano: 4790, su: 5000, riparteAlle: '2026-12-24T23:00:00.000Z', identita: [], ora: null };
  const riga = (letturePunta) => rigaRichiesteGithub({ ...base, letturePunta }).slice(1).join('\n');
  const alle = '2026-12-24T22:42:00.000Z';
  const testo = riga({ fallite: 13, senzaBiglietto: 4, motivi: [
    { motivo: 'tempo_scaduto', fallite: 9, senzaBiglietto: 3, ultimaAlle: alle },
    { motivo: 'github_502', fallite: 3, senzaBiglietto: 0, ultimaAlle: alle },
    { motivo: 'limite_secondario', fallite: 1, senzaBiglietto: 1, ultimaAlle: alle },
  ] });
  assert.match(testo, /ultima ora: 13 tentativi, 4 lavori rimasti senza biglietto/);
  assert.match(testo, /tempo scaduto 9 \(l'ultima alle 22:42 UTC\), risposta 502 3 .*, limite secondario 1 /);
  assert.match(riga({ fallite: 0, senzaBiglietto: 0, motivi: [] }), /non lette nell'ultima ora: 0\./);
  assert.equal(riga(undefined), '', 'un server di prima non lo manda');
  assert.doesNotMatch(riga({ fallite: 1, senzaBiglietto: 0, motivi: [{ motivo: 'fondi tutto', fallite: 1, ultimaAlle: alle }] }), /fondi/);
});
