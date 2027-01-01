// #4306, giro 3 — cambiato il piano energetico a batteria, Windows tace anche nel piano nuovo. powercfg è finto, il resto è vero.
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';

const A = '381b4222-f694-41f0-9685-ff5bb260df2e';
const B = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';

test('r8 — piano energetico cambiato a batteria: al 10% l\'avviso di Windows tace anche nel piano nuovo', async ({ app }, info) => {
  await app.evaluate(async (_, a) => {
    const req = globalThis.process.getBuiltinModule('module').createRequire(a.radice);
    req('node:fs').mkdirSync(a.dove, { recursive: true });
    const W = req('./src/main/services/avvisoBatteriaWindows.js');
    const pc = globalThis.__pc = { attivo: a.A, piani: { [a.A]: { ac: 1, dc: 1 }, [a.B]: { ac: 1, dc: 1 } } };
    const hex = (n) => `0x${n.toString(16).padStart(8, '0')}`;
    W._perProve.usa({ dove: a.dove, powercfg: ([cosa, g, , , v]) => {
      if (cosa === '/getactivescheme') return `GUID: ${pc.attivo} (piano)`;
      if (cosa === '/setacvalueindex') pc.piani[g].ac = Number(v);
      if (cosa === '/setdcvalueindex') pc.piani[g].dc = Number(v);
      return cosa === '/qh' ? `CA: ${hex(pc.piani[g].ac)}\nCC: ${hex(pc.piani[g].dc)}\n` : '';
    } });
    await globalThis.SN_AVVISI_CENTRO_MAIN.avvia({ computer: {
      finestra: async () => null, interoFinito: null, cariche: async () => new Map(), collegamenti: () => '', online: () => true, firmaRete: () => 'a',
      leggi: async () => null, nomeRete: async (n) => n, dispositivi: true, elenco: async () => ({ ok: true }), collegati: async () => [], radioSpenta: () => false,
      davanti: () => false, windows: W,
    } });
  }, { A, B, dove: info.outputPath('filo'), radice: join(process.cwd(), 'package.json') });
  const scende = (livello) => app.evaluate((_, l) => globalThis.SN_AVVISI_CENTRO_MAIN._perProve.batteria({ livello: l, collegata: false }), livello);
  const valori = (g) => app.evaluate((_, x) => ({ ...globalThis.__pc.piani[x] }), g);
  await scende(50);
  await expect.poll(() => valori(A)).toEqual({ ac: 0, dc: 0 });
  await app.evaluate((_, b) => { globalThis.__pc.attivo = b; }, B);
  for (const l of [40, 30, 20, 15, 11]) await scende(l);
  await expect.poll(() => valori(B), { timeout: 5000 }).toEqual({ ac: 0, dc: 0 });
});
