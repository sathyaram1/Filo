// Verifica #2395, giro 1: il giro che sonda i dispositivi Bluetooth con la home aperta, su un orologio finto.
// Il modulo gira in un contesto suo (vm) col suo tempo; nessuna finestra: il computer e la home sono finti.

import { test, expect } from '../../fixtures/electron.mjs';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const RADICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require(path.join(RADICE, 'src/shared/constants.js'));

const MIN = 60 * 1000;

// Il modulo dei dispositivi vicini con un orologio che avanza solo quando lo dice la prova.
function mondo(impostazioni) {
  let ora = Date.parse('2026-12-09T18:00:00');
  const timer = [];
  const Vera = Date;
  class Finta extends Vera {
    constructor(...a) { super(...(a.length ? a : [ora])); }
    static now() { return ora; }
  }
  const sb = {
    console,
    Date: Finta,
    setTimeout: (fn, ms) => { const t = { fn, at: ora + (Number(ms) || 0), unref() {} }; timer.push(t); return t; },
    clearTimeout: (t) => { const i = timer.indexOf(t); if (i >= 0) timer.splice(i, 1); },
    SN_CONST: { sondaggioBluetooth: globalThis.SN_CONST.sondaggioBluetooth },
    SN_MSG: { MSG: { SISTEMA_ELENCO: 'sistema_elenco' } },
    SN_STORAGE: { getRaw: async (_k, d) => d, setRaw: async () => {}, getSettings: async () => impostazioni },
  };
  sb.globalThis = sb;
  vm.createContext(sb);
  const file = path.join(RADICE, 'src/main/services/dispositiviVicini.js');
  const avvolto = vm.runInContext(`(function (require, module, exports) {${fs.readFileSync(file, 'utf8')}\n})`, sb, { filename: file });
  const modulo = { exports: {} };
  avvolto((m) => { if (m === './handlers') return { broadcastToFiloPages() {} }; throw new Error(`non serve: ${m}`); }, modulo, modulo.exports);
  const svuota = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };
  async function avanza(ms) {
    const fine = ora + ms;
    for (;;) {
      await svuota();
      timer.sort((a, b) => a.at - b.at);
      if (!timer.length || timer[0].at > fine) break;
      const t = timer.shift();
      ora = Math.max(ora, t.at);
      t.fn();
    }
    ora = fine;
    await svuota();
  }
  return { V: modulo.exports, avanza };
}

const disp = (indirizzo, nome, altro = {}) => ({ indirizzo, nome, collegato: false, ...altro });

test('r1 con la home aperta da un po\', la cassa accesa adesso è già fra quelli in vista quando si apre il riquadro', async () => {
  const { V, avanza } = mondo({ bluetoothSondaggio: 'normale' });
  const accesi = new Set(['a']);
  const sondati = [];
  V.usaSonda(async (ind) => { sondati.push(ind); return { presente: accesi.has(ind) }; }, { homeInVista: () => true });
  const lista = ['a', 'b', 'c', 'd', 'e', 'f'].map((x) => disp(x, `Dispositivo ${x}`));
  // La home si apre e legge l'elenco (il precarico); poi resta aperta e nessuno lo rilegge.
  await V.elencoLetto(lista, { acceso: true });
  await avanza(5 * MIN);
  // L'utente accende la cassa e, tre minuti dopo, apre il riquadro: l'opzione di serie promette circa due minuti.
  accesi.add('c');
  await avanza(3 * MIN);
  const out = await V.decoraElenco(lista, { acceso: true });
  const cassa = out.find((x) => x.indirizzo === 'c');
  expect(cassa.gruppo, `sondati: ${sondati.length}, l'ultimo a ${sondati.length ? 'qualche minuto fa' : '-'}`).toBe('primi');
});

test('r3 con un mouse Bluetooth collegato, «Controlla spesso» rivede tutti gli abbinati entro i tre minuti', async () => {
  const { V, avanza } = mondo({ bluetoothSondaggio: 'normale' });
  const sondati = new Set();
  V.usaSonda(async (ind) => { sondati.add(ind); return { presente: false }; }, { homeInVista: () => true });
  const lista = [disp('m', 'MX Master', { collegato: true, le: true }), ...['a', 'b', 'c', 'd', 'e', 'f'].map((x) => disp(x, `Cuffie ${x}`))];
  // L'elenco si rilegge ogni mezzo minuto: il giro non si ferma per mancanza di letture.
  for (let i = 0; i < 6; i++) {
    await V.elencoLetto(lista, { acceso: true });
    await avanza(30 * 1000);
  }
  expect([...sondati].sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
});
