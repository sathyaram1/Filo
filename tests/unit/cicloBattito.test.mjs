// Il ciclo del battito (#3248): batte alla sua scadenza e subito quando cambia chi è uscito; a un segnale manda il
// commiato con la riga d'uscita e muore col codice del segnale; a biglietto morto esce da solo, come prima.
import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

import { cicloBattito } from '../../scripts/lib/ciclo-battito.mjs';

function banco({ risposte = [], passi = [], finito = false } = {}) {
  let ora = 0;
  const battiti = [];
  const proc = new EventEmitter();
  const fatto = { battiti, uscite: [], finiti: [], proc, log: [] };
  let i = 0;
  const eventi = [];
  const osservatore = {
    finito: () => (typeof finito === 'function' ? finito() : finito),
    passo: () => { const p = passi[i] || null; i += 1; if (p) { eventi.push(p); return true; } return false; },
    eventi: () => eventi.map((e) => ({ ...e })),
  };
  const opzioni = {
    biglietto: 'b', osservatore, proc,
    batti: async (b, o) => { battiti.push({ ora, ...o }); return risposte.shift() || { ok: true, expiresAt: 'x' }; },
    finito: (m) => fatto.finiti.push(m),
    attesa: () => 10 * 60000, ritentaMs: 2 * 60000, tettoGuastoMs: 60 * 60000, passoMs: 60000,
    dormi: async (ms) => { ora += ms; if (ora > 3 * 3600000) fatto.uscite.push('troppo'); },
    adesso: () => ora, log: (m) => fatto.log.push(m), esci: (c) => fatto.uscite.push(c),
  };
  return { fatto, opzioni, eventi, avanza: (ms) => { ora += ms; } };
}

test('batte ogni dieci minuti e subito quando qualcuno esce, con la riga d\'uscita intera', async () => {
  const { fatto, opzioni } = banco({
    passi: [null, null, { chi: 'claude', ms: 120000 }],
    risposte: [{ ok: true, expiresAt: 'x' }, { ok: true, expiresAt: 'x' }, { ok: false, final: true, reason: 'dead_ticket' }],
  });
  const codice = await cicloBattito(opzioni);
  assert.equal(codice, 0);
  assert.deepEqual(fatto.battiti.map((b) => [b.ora, b.uscita.eventi.length, b.soloUscita]), [[0, 0, undefined], [120000, 1, undefined], [600000 + 120000, 1, undefined]]);
  assert.deepEqual(fatto.finiti, ['dead_ticket']);
  assert.deepEqual(fatto.uscite, [0]);
  assert.equal(fatto.proc.listenerCount('SIGTERM'), 0, 'i gestori si tolgono all\'uscita');
});

test('un intoppo si ribatte ogni due minuti; dopo un\'ora di canale perso il ciclo esce', async () => {
  const giu = { ok: false, final: false, reason: 'network', detto: 'rete giù' };
  const { fatto, opzioni } = banco({ risposte: Array.from({ length: 40 }, () => ({ ...giu })) });
  const codice = await cicloBattito(opzioni);
  assert.equal(codice, 0);
  assert.equal(fatto.battiti.length, 31);
  assert.match(fatto.log[0], /intoppo \(rete giù\)/);
  assert.match(fatto.log.at(-1), /canale irraggiungibile da 60 minuti/);
});

test('a SIGTERM il commiato porta chi era già uscito e il battito col segnale, poi esce con 143', async () => {
  const { fatto, opzioni } = banco({ passi: [{ chi: 'worker', ms: 5 }] });
  const dormi = opzioni.dormi;
  let colpito = false;
  opzioni.dormi = async (ms) => {
    await dormi(ms);
    if (!colpito) { colpito = true; fatto.proc.emit('SIGTERM'); await new Promise((r) => setImmediate(r)); }
  };
  const codice = await cicloBattito(opzioni);
  assert.equal(codice, 143);
  const commiato = fatto.battiti.at(-1);
  assert.equal(commiato.soloUscita, true);
  assert.deepEqual(commiato.uscita.eventi, [{ chi: 'worker', ms: 5 }, { chi: 'battito', ms: 60000, segnale: 'SIGTERM' }]);
  assert.equal(commiato.entro, 60000 + 8000);
  assert.deepEqual(fatto.uscite, [143]);
});

test('un segnale che il sistema non lascia ascoltare (SIGQUIT su Windows) non ferma il battito', async () => {
  const { fatto, opzioni } = banco({ risposte: [{ ok: false, final: true, reason: 'dead_ticket' }] });
  const on = fatto.proc.on.bind(fatto.proc);
  fatto.proc.on = (s, g) => { if (s === 'SIGQUIT') throw new Error('uv_signal_start ENOSYS'); return on(s, g); };
  assert.equal(await cicloBattito(opzioni), 0);
  assert.equal(fatto.battiti.length, 1);
});

test('a SIGHUP con il biglietto già finito non manda niente', async () => {
  const { fatto, opzioni } = banco({ finito: true });
  opzioni.dormi = async () => { fatto.proc.emit('SIGHUP'); await new Promise((r) => setImmediate(r)); };
  const codice = await cicloBattito(opzioni);
  assert.equal(codice, 129);
  assert.equal(fatto.battiti.filter((b) => b.soloUscita).length, 0);
});
