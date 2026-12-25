// #3271 — computer(stato): la lettura fresca che il modello chiede quando la domanda è proprio su batteria, rete,
// Bluetooth o uso della settimana (src/main/services/letturaComputer.js).

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const m of ['constants', 'actionLevels', 'actionTools', 'contenutoEsterno', 'sistema', 'filoState']) require(`../../src/shared/${m}.js`);
const Lettura = require('../../src/main/services/letturaComputer.js');
const T = globalThis.SN_ACTION_TOOLS;

const PIENO = {
  letto: Date.now(),
  batteria: { livello: 42, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa' },
  bluetooth: { acceso: true, dispositivi: ['Cuffie'] },
  volume: { livello: 40, muto: false },
  wifi: { acceso: true },
};
afterEach(() => { delete globalThis.SN_SISTEMA_MAIN; delete globalThis.SN_LIMITE_MAIN; });

test('ogni cosa che lo schema offre si legge, e quella non riconosciuta legge tutto', () => {
  const azione = (cosa) => T.toolCallsToActions([{ id: '1', name: 'computer', arguments: JSON.stringify({ azione: 'stato', ...(cosa ? { cosa } : {}) }) }])[0];
  assert.equal(azione('batteria').type, 'LEGGI_COMPUTER');
  for (const c of Lettura.COSE) assert.equal(Lettura.cosaDi(azione(c)), c);
  assert.equal(Lettura.cosaDi({ cosa: 'Wi-Fi' }), 'rete');
  assert.equal(Lettura.cosaDi({ cosa: 'boh' }), '');
  assert.equal(Lettura.cosaDi({}), '');
});

test('la batteria chiesta è quella letta adesso, e arriva solo lei', async () => {
  globalThis.SN_SISTEMA_MAIN = { stato: () => ({ ...PIENO, batteria: { ...PIENO.batteria, percentuale: 90 } }), statoFresco: async () => PIENO };
  const o = await Lettura.leggi({ cosa: 'batteria' });
  assert.equal(o.fresco, true);
  const testo = Lettura.perModello(o);
  assert.match(testo, /Letto adesso:[\s\S]*Batteria: 42%/);
  assert.doesNotMatch(testo, /90%|Casa|Cuffie/);
});

test('i nomi di reti e dispositivi arrivano in busta', async () => {
  globalThis.SN_SISTEMA_MAIN = { stato: () => PIENO, statoFresco: async () => PIENO };
  const o = await Lettura.leggi({ cosa: 'rete' });
  assert.ok(o.nomi.some((n) => n.includes('Casa')));
  assert.ok(o.righe.every((r) => !r.includes('Casa')), 'fuori dalla busta il nome non c\'è');
  assert.match(Lettura.perModello(o), /Casa/);
});

test('se la lettura nuova non arriva si dice di quando è quella che c\'è; mai letto è sconosciuto', async () => {
  const letto = new Date(2026, 11, 20, 9, 5).getTime();
  globalThis.SN_SISTEMA_MAIN = { stato: () => ({ ...PIENO, letto }), statoFresco: async () => null };
  assert.match(Lettura.perModello(await Lettura.leggi({ cosa: 'batteria' })), /non è arrivata.*20\/12 09:05[\s\S]*42%/);
  globalThis.SN_SISTEMA_MAIN = { stato: () => null, statoFresco: async () => null };
  const mai = Lettura.perModello(await Lettura.leggi({ cosa: 'batteria' }));
  assert.match(mai, /sconosciuto/);
  assert.doesNotMatch(mai, /\d%/);
});

test('l\'uso della settimana si rilegge forzando la lettura, e si aspetta', async () => {
  let forzata = null;
  let lettoIl = Date.now() - 3600 * 1000;
  let pct = 73;
  globalThis.SN_LIMITE_MAIN = {
    leggi: async (o) => { await new Promise((ok) => setTimeout(ok, 30)); forzata = o; lettoIl = Date.now(); pct = 40; },
    perLePagine: () => ({ personale: true, resta: pct, testoPercentuale: `${pct}%`, stato: 'attivo', lettoIl }),
  };
  const o = await Lettura.leggi({ cosa: 'settimana' });
  assert.deepEqual(forzata, { forza: true });
  assert.equal(o.fresco, true);
  assert.match(Lettura.perModello(o), /40%/);
});
