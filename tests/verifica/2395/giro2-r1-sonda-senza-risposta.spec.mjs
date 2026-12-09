// Verifica #2395, giro 2: un dispositivo che Windows non trova non deve fermare il giro sugli altri.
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

test('r1 un abbinato che Windows non trova non ferma la ricerca: la cassa accesa compare fra quelli in vista', async () => {
  const { V, avanza } = mondo({ bluetoothSondaggio: 'normale' });
  const sondati = new Set();
  // «a» è un abbinato per cui Windows non dà risposta (la sonda torna null, «non si sa»); «c» è la cassa, accesa.
  V.usaSonda(async (ind) => { sondati.add(ind); return ind === 'a' ? null : { presente: ind === 'c' }; }, { homeInVista: () => true });
  const lista = ['a', 'b', 'c', 'd'].map((x) => disp(x, `Dispositivo ${x}`, { visto: Date.parse('2026-12-01T10:00:00') }));
  await V.elencoLetto(lista, { acceso: true });
  await avanza(8 * MIN);
  const out = await V.decoraElenco(lista, { acceso: true });
  const cassa = out.find((x) => x.indirizzo === 'c');
  expect([...sondati].sort(), 'gli abbinati cercati in otto minuti').toEqual(['a', 'b', 'c', 'd']);
  expect(cassa.gruppo).toBe('primi');
});
