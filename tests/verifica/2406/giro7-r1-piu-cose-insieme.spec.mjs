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
async function comando(app, page, frase, argomenti) {
  await modelloFinto(app, [{ toolCalls: [{ id: 'v1', name: 'VOLUME', arguments: JSON.stringify(argomenti) }] }, { text: 'Ho finito.' }]);
  await chiedi(page, frase);
  await expect.poll(() => fatti(app), { timeout: 15_000 }).not.toEqual([]);
  await expect(page.locator('#bubbles .dash-activity').last()).toHaveAttribute('data-phase', 'done', { timeout: 15_000 });
}
const fatti = (app) => app.evaluate(() => globalThis.__fatti);
// Cosa legge il modello dopo il comando: da lì risponde all'utente. Vuoto se il turno si è chiuso senza richiamarlo.
const letto = (app) => app.evaluate(() => ((globalThis.__chatFinta_calls || []).at(-1) || []).filter((m) => m.role === 'tool').map((m) => m.content).at(-1) || '');

test.afterEach(async ({ app }) => {
  await app.evaluate(() => globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null)).catch(() => {});
  await ripristina(app).catch(() => {});
});

test('r1 Zoom sulle cuffie e il microfono della webcam in un comando solo: cambia anche il microfono, o Filo sa di no', async ({ app }) => {
  await computer(app);
  const page = await home(app);
  await comando(app, page, 'metti Zoom sulle cuffie e usa il microfono della webcam', { programma: 'Zoom', uscita: 'cuffie', microfono: 'webcam' });
  expect(await fatti(app)).toContainEqual(['zoom', 'cuffie']);
  const cambiato = (await fatti(app)).some(([, id]) => id === 'webcam');
  const detto = await letto(app);
  expect(cambiato || /microfono/i.test(detto), `il microfono è rimasto com'era, e il modello ha letto: ${detto || '(niente)'}`).toBe(true);
});

test('r1 l\'audio passa sulle cuffie ma il microfono chiesto non c\'è: Filo sa che le cuffie sono andate', async ({ app }) => {
  await computer(app);
  const page = await home(app);
  await comando(app, page, 'usa le cuffie e il microfono da tavolo', { uscita: 'cuffie', microfono: 'tavolo' });
  expect(await fatti(app)).toEqual([['computer', 'cuffie']]);
  await expect.poll(() => letto(app)).not.toBe('');
  expect(await letto(app)).toContain('WH-1000XM4');
});

test('r1 Zoom passa sulle cuffie ma il suo volume non cambia: Filo sa che lo spostamento è andato', async ({ app }) => {
  await computer(app, { rompiVolume: true });
  const page = await home(app);
  await comando(app, page, 'metti Zoom sulle cuffie al 30%', { programma: 'Zoom', uscita: 'cuffie', livello: 30 });
  expect(await fatti(app)).toEqual([['zoom', 'cuffie']]);
  await expect.poll(() => letto(app)).not.toBe('');
  expect(await letto(app)).toContain('WH-1000XM4');
});
