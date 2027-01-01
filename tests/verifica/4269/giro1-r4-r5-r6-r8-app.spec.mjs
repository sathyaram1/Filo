// #4269 giro 1 — dall'app coi comandi di Windows finti: il titolo di ogni caso porta il suo rilievo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { pc, programma, bolla, GIORNO } from './_pc.mjs';

const proponi = (app) => app.evaluate(async () => { const r = await globalThis.SN_SALUTE_MAIN.proponi({ chiesto: true }); return r.piano ? r.piano.voci.map((v) => v.id) : []; });
const fraUnaSettimana = (app) => app.evaluate(async (_e, ms) => { globalThis.__sis.adesso += ms; return globalThis.SN_SALUTE_MAIN.controlla(); }, 8 * GIORNO);

test('r4 tornato al driver di prima, la settimana dopo Filo non lo ripropone da solo', async ({ app }) => {
  await pc(app);
  const casa = await home(app);
  expect(await proponi(app)).toEqual(['d-1']);
  await bolla(casa, 'proposta').getByRole('button', { name: 'Sistema tutto' }).click();
  await expect(bolla(casa, 'resoconto')).toContainText('Ho installato', { timeout: 15000 });
  await bolla(casa, 'resoconto').locator('.filo-spiega').click();
  const riga = casa.locator('.filo-spiega-riquadro').last().locator('.dash-salute-riga', { hasText: 'Driver' });
  await riga.click({ button: 'right' });
  await menuDi(casa).scegli('Torna al driver di prima');
  await expect(riga).toContainText('tornato quello di prima');
  expect(await fraUnaSettimana(app)).not.toBe('detto');
});

test('r4 un antivirus che l\'utente ha lasciato alla domanda non finisce sotto «Sistema tutto» quando scade', async ({ app }) => {
  await pc(app, { offerte: { driver: [], antivirus: { possibile: true, difesa: false, altri: [{ nome: 'McAfee', attivo: true }] } }, installati: [programma('p-mc', 'McAfee LiveSafe')], uso: [{ nome: '{6D80}\\blender\\blender.exe', quando: Date.now() }] });
  await home(app);
  await proponi(app);
  const casa = await home(app);
  await expect(bolla(casa, 'programmi')).toContainText('McAfee');
  await app.evaluate(async (_e, ms) => { const g = globalThis.__sis; g.adesso += ms; g.offerte = { ...g.offerte, antivirus: { possibile: true, difesa: true, altri: [{ nome: 'McAfee', attivo: false }] } }; }, 8 * GIORNO);
  expect(await proponi(app)).not.toContain('p-mc');
});

test('r5 un driver che si completa col riavvio si può riportare a quello di prima', async ({ app }) => {
  await pc(app, { esiti: { 'd-1': { ok: true, letto: false, riavvio: true, ora: { versione: '31.0.1.1', inf: 'oem1.inf' } } } });
  const casa = await home(app);
  await proponi(app);
  await bolla(casa, 'proposta').getByRole('button', { name: 'Sistema tutto' }).click();
  const r = bolla(casa, 'resoconto');
  await expect(r).toContainText('prossimo riavvio', { timeout: 15000 });
  await app.evaluate(async () => { const g = globalThis.__sis; g.avviato = g.adesso + 60000; g.offerte = { ...g.offerte, driver: [] }; await globalThis.SN_SALUTE_MAIN.controlla(); });
  await expect(r).toContainText('Ho installato il driver');
  await r.locator('.filo-spiega').click();
  await casa.locator('.filo-spiega-riquadro').last().locator('.dash-salute-riga', { hasText: 'Driver' }).click({ button: 'right' });
  await expect.poll(() => menuDi(casa).scritte()).toContain('Torna al driver di prima');
});

test('r6 persa la finestra di Windows, dal messaggio si riprova', async ({ app }) => {
  await pc(app, { permesso: 'rifiutato' });
  const casa = await home(app);
  await proponi(app);
  await bolla(casa, 'proposta').getByRole('button', { name: 'Sistema tutto' }).click();
  await expect(bolla(casa, 'resoconto')).toContainText('hai detto no al permesso', { timeout: 15000 });
  await expect(casa.locator('.dash-salute .dash-salute-azioni button', { hasText: /Riprova|Continua|Sistema/ }).first()).toBeVisible();
});

test('r8 chi chiede in generale non aspetta Windows Update per avere una risposta', async ({ app }) => {
  await pc(app, { attesaOfferte: 20000 });
  await home(app);
  const ms = await app.evaluate(async () => { const t = Date.now(); await globalThis.SN_SALUTE_MAIN.proponi({ chiesto: true }); return Date.now() - t; });
  expect(ms).toBeLessThan(10000);
});
