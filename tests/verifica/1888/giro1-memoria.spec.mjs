// Verifica #1888 giro 1: memoria del processo principale con 50 e 100 MB di Cronologia AI, deposito leggero e intero.

import { test, expect } from '../../fixtures/electron.mjs';

test('memoria: il deposito leggero non cresce con lo storico come quello intero', async ({ app }) => {
  test.setTimeout(400_000);
  const r = await app.evaluate(async ({ app: a }) => {
    const rq = process.mainModule.require;
    const path = rq('node:path');
    const fs = rq('node:fs');
    rq('v8').setFlagsFromString('--expose-gc');
    const gc = rq('vm').runInNewContext('gc');
    const { creaDeposito } = rq(path.join(a.getAppPath(), 'src/main/services/depositoAggiunte.js'));
    const H = globalThis.SN_HISTORY;
    const meseDi = (it) => new Date(it.timestamp).toISOString().slice(0, 7);
    const ricomponi = (l, d) => ({ ...l, input: d.input });
    const base = path.join(a.getPath('userData'), 'memoria-1888');
    const pagina = 'contenuto della pagina letta per rispondere alla domanda, '.repeat(700);
    const risposta = 'una risposta del modello di media lunghezza, '.repeat(35);
    function scrivi(cartella, mb) {
      fs.rmSync(cartella, { recursive: true, force: true });
      const d = creaDeposito({ cartella, meseDi });
      let byte = 0; let i = 0;
      while (byte < mb * 1024 * 1024) {
        const lotto = [];
        for (let k = 0; k < 100; k++, i++) {
          const v = { id: `m-${i}`, timestamp: new Date(Date.UTC(2026, i % 12, 1 + (i % 27))).toISOString(), action: 'filo_chat', model: 'm',
            input: { threadMessages: [{ role: 'user', content: `domanda numero ${i}` }], pageText: pagina }, output: `${risposta} ${i}`, costEur: 0.001 };
          byte += JSON.stringify(v).length;
          lotto.push(v);
        }
        d.aggiungiMolti(lotto);
      }
      return i;
    }
    const heap = () => { gc(); gc(); return process.memoryUsage().heapUsed; };
    const misura = async (cartella, leggero) => {
      const prima = heap();
      const d = creaDeposito(leggero ? { cartella, meseDi, leggero: H.vistaPagina, ricomponi, recenti: 50 } : { cartella, meseDi });
      await d.carica();
      const dopo = heap();
      const n = d.numero();
      return { mb: Math.round((dopo - prima) / 1048576), n, tieni: d };
    };
    const out = {};
    for (const mb of [50, 100]) {
      const c = path.join(base, String(mb));
      const voci = scrivi(c, mb);
      const leg = await misura(c, true);
      leg.tieni = null;
      const int = await misura(c, false);
      int.tieni = null;
      out[mb] = { voci, leggero: leg.mb, intero: int.mb };
      fs.rmSync(c, { recursive: true, force: true });
    }
    return out;
  });
  console.log(`[verifica 1888] memoria: ${JSON.stringify(r)}`);
  expect(r[100].leggero).toBeLessThan(r[100].intero / 5);
});
