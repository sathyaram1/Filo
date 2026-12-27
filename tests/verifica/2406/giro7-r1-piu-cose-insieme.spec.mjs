// #2406 giro 7, r1 — una richiesta di più cose sull'audio: o si fanno tutte, o Filo sa quali sono state fatte e quali no.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

async function computer(app, { rompiVolume = false } = {}) {
  await app.evaluate((_, rotto) => {
    globalThis.__fatti = [];
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      audioElenco: async () => ({
        ok: true, porta: true,
        uscite: [{ id: 'casse', nome: 'Altoparlanti', breve: 'Altoparlanti', icona: 'casse', attuale: true }, { id: 'cuffie', nome: 'WH-1000XM4', breve: 'WH-1000XM4', icona: 'cuffie' }],
        ingressi: [{ id: 'interno', nome: 'Microfono interno', attuale: true }, { id: 'webcam', nome: 'Microfono della webcam' }],
        sessioni: [{ pid: 9, id: 'zoom', nome: 'Zoom', volume: 70, muto: false, attivo: true, uscita: 'casse', flussi: [1] }],
      }),
      audioUscita: async (p) => { globalThis.__fatti.push([p.programma || 'computer', p.uscita]); return { ok: true }; },
      volume: async (p) => (rotto ? { ok: false, errore: 'comando' } : { ok: true, volume: p.livello, muto: false, prima: 40 }),
      audioProgramma: async (p) => (rotto ? { ok: false, errore: 'programma-muto' } : { ok: true, volume: p.livello, muto: false, prima: 70 }),
    });
  }, rompiVolume);
}
// Cosa legge il modello dopo il comando: da lì risponde all'utente.
async function esito(app, page, argomenti) {
  await modelloFinto(app, [{ toolCalls: [{ id: 'v1', name: 'VOLUME', arguments: JSON.stringify(argomenti) }] }, { text: 'Risposta.' }]);
  await chiedi(page, 'sistema l\'audio');
  const letto = () => app.evaluate(() => ((globalThis.__chatFinta_calls || []).at(-1) || []).filter((m) => m.role === 'tool').map((m) => m.content).at(-1) || '');
  await page.waitForTimeout(3000);
  console.log('CALLS', JSON.stringify(await app.evaluate(() => (globalThis.__chatFinta_calls || []).map((c) => c.slice(-3)))).slice(0, 3000));
  await expect.poll(letto, { timeout: 15_000 }).not.toBe('');
  return letto();
}
const fatti = (app) => app.evaluate(() => globalThis.__fatti);

test.afterEach(async ({ app }) => {
  await app.evaluate(() => globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null)).catch(() => {});
  await ripristina(app).catch(() => {});
});

test('r1 «metti Zoom sulle cuffie e usa il microfono della webcam» in un comando solo cambia anche il microfono, o dice di no', async ({ app }) => {
  await computer(app);
  const page = await home(app);
  const letto = await esito(app, page, { programma: 'Zoom', uscita: 'cuffie', microfono: 'webcam' });
  expect(await fatti(app)).toContainEqual(['zoom', 'cuffie']);
  const cambiato = (await fatti(app)).some(([, id]) => id === 'webcam');
  expect(cambiato || /microfono/i.test(letto), `il modello legge: ${letto}`).toBe(true);
});

test('r1 l\'audio passa sulle cuffie ma il microfono chiesto non c\'è: Filo sa che le cuffie sono andate', async ({ app }) => {
  await computer(app);
  const page = await home(app);
  const letto = await esito(app, page, { uscita: 'cuffie', microfono: 'tavolo' });
  expect(await fatti(app)).toEqual([['computer', 'cuffie']]);
  expect(letto).toContain('WH-1000XM4');
});

test('r1 Zoom passa sulle cuffie ma il suo volume non cambia: Filo sa che lo spostamento è andato', async ({ app }) => {
  await computer(app, { rompiVolume: true });
  const page = await home(app);
  const letto = await esito(app, page, { programma: 'Zoom', uscita: 'cuffie', livello: 30 });
  expect(await fatti(app)).toEqual([['zoom', 'cuffie']]);
  expect(letto).toContain('WH-1000XM4');
});
