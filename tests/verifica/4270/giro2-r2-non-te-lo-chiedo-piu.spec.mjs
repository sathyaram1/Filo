import { test, expect } from '../../fixtures/electron.mjs';
import { computer, DISCO_JS, MB } from './aiuto.mjs';

const promette = (v) => v.pulsanti.some((p) => p.risposta === 'lascia' && /non te lo chiedo più/i.test(p.hover));

test('r2: copie lasciate, poi una copia in più: le due lasciate non tornano in discussione', async ({ app }) => {
  const pc = await computer(app);
  const copia = (d) => pc.scrivi(`Backup/${d}/a.zip`, Buffer.alloc(2 * MB, 'a'), 100);
  copia('gennaio');
  copia('febbraio');
  expect(await pc.notteEMattina()).toBe('detto');
  const [{ id }] = await pc.messaggi();
  expect(promette(await pc.vista(id))).toBe(true);
  await pc.rispondi(id, 'lascia');
  copia('marzo');
  await app.evaluate(() => globalThis.SN_SALUTE_MAIN.leggiTutto());
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_SALUTE_MAIN.perPreferenze()).lunga.stato)).toBe('fatta');
  const { domande } = await app.evaluate(() => globalThis.SN_SALUTE_MAIN.perPreferenze());
  expect(domande.map((d) => d.pulsanti[0].hover).join('\n')).not.toMatch(/gennaio|febbraio/);
});

test('r2: «Va bene così» su chi si è preso lo spazio: o non torna, o non promette di non tornare', async ({ app }) => {
  const pc = await computer(app);
  pc.scrivi('.cache/google-chrome/a.bin', Buffer.alloc(60 * MB, 'a'));
  await pc.controlla();
  await pc.controlla();
  await app.evaluate((_e, DISCO_JS) => {
    const GB = 1024 ** 3;
    const D = process.mainModule.require(DISCO_JS);
    const g = globalThis.__pc;
    g.preso = 0;
    const { cammina } = D;
    D.cammina = async (st, o) => { const r = await cammina(st, o); for (const [p, v] of Object.entries(st.mappa)) if (p.endsWith('google-chrome')) v.d += g.preso * GB; return r; };
    const disco = () => ({ liberi: (300 - g.preso) * GB, totali: 476 * GB });
    globalThis.SN_SALUTE_MAIN.imposta({ disco: async () => disco(), leggi: async () => ({ quando: g.quando, disco: disco(), file: [], avvii: [], programmi: [], aggiornamenti: null }) });
  }, DISCO_JS);
  const calo = async (preso) => {
    await pc.poi({ preso });
    const prima = (await pc.messaggi()).length;
    for (let n = 0; n < 4; n++) {
      await pc.giro();
      await pc.controlla();
      await pc.mattina();
      await pc.controlla();
      const m = await pc.messaggi();
      if (m.length > prima) return m.at(-1);
    }
    return null;
  };
  const primo = await calo(5);
  expect(primo.testo).toContain('Chrome');
  const promesso = promette(await pc.vista(primo.id));
  await pc.rispondi(primo.id, 'lascia');
  const secondo = await calo(10);
  expect(promesso && !!secondo).toBe(false);
});
