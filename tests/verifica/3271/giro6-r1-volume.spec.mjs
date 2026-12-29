// #3271 giro 6, r1 — a «a quanto è il volume?» lo stato e il manuale mandano a rileggere il computer: fra le voci che lo
// strumento offre al modello ce ne dev'essere una che riporta il volume di adesso.

import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

test('r1 il volume è fra le cose che si possono rileggere sul momento', async ({ app }) => {
  await home(app);
  const letti = await app.evaluate(async (e) => {
    const S = globalThis.SN_SISTEMA_MAIN._perProve;
    const c = (v) => ({ batteria: null, rete: { online: true, tipo: 'cavo' }, bluetooth: null, volume: { livello: v, muto: false } });
    await S.usaLettore(async () => c(40));
    await S.leggiOra();
    S.usaLettore(async () => c(75));
    const L = process.mainModule.require(`${e.app.getAppPath()}/src/main/services/letturaComputer`);
    const offerte = globalThis.SN_ACTION_TOOLS.SCHEMI?.LEGGI_COMPUTER?.properties?.cosa?.enum || L.COSE;
    const out = {};
    for (const cosa of offerte.filter((x) => x !== 'settimana')) out[cosa] = L.perModello(await L.leggi({ cosa }));
    return out;
  });
  expect(Object.keys(letti)).toContain('batteria');
  expect(Object.values(letti).some((t) => t.includes('Volume: 75%')), JSON.stringify(letti)).toBe(true);
});
