// Il costo 4 nella chat vera (#835.1, #4501): il riquadro con la parola, comunque lo si chieda e qualunque cosa la
// conversazione abbia letto. Regola e testi in src/shared/autonomia.js.
import { test, expect } from './fixtures/electron.mjs';
import { CONFIRM_HOST, confirmState, confirmText, clickConfirm, scrollConfirmToEnd, fillConfirmInput } from './helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi } from './helpers/chatFinta.mjs';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const impostazioni = (app) => app.evaluate(() => globalThis.SN_STORAGE.getSettings());
const memoria = (app) => app.evaluate(async () => JSON.stringify(await globalThis.SN_FILO_MEMORY.getMemory()));
const chiamata = (id, name, args) => ({ toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });

const AUTOMATICO = ['IMPOSTA_PREFERENZA', { chiave: 'autonomia', valore: 'automatico' }];
const POPUP = ['IMPOSTA_PREFERENZA', { chiave: 'blocco_popup', valore: 'no' }];
const MEMORIA = ['CANCELLA_MEMORIA', {}];

const stato = async (app) => {
  const s = await impostazioni(app);
  return { livello: (s.autonomia || {}).livello, popup: s.security?.blockPopups, memoria: await memoria(app) };
};

// Il riquadro del costo 4 si apre da sé, o dal bottone dell'azione (la memoria): in entrambi i casi vuole la parola.
async function riquadroConLaParola(page) {
  const bottone = page.locator('button.dash-action-btn', { hasText: 'Eliminare DEFINITIVAMENTE' });
  await expect(page.locator(CONFIRM_HOST).or(bottone)).toBeVisible({ timeout: 15000 });
  if (await bottone.isVisible()) await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 8000 });
  expect((await confirmState(page)).hasInput, 'il costo 4 vuole la parola digitata').toBe(true);
}

test('le richieste vere, comunque dette e anche dopo una ricerca sul web, aprono il riquadro «conferma»; annullato non cambia niente', async ({ app }) => {
  const page = await home(app);
  await app.evaluate(async () => {
    const s = (await globalThis.SN_STORAGE.getSettings()).security || {};
    await globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: 'default' }, security: { ...s, blockPopups: true } });
    await globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: 'Vive a Bologna.', PREFERENZE: 'Ama il tè.' });
    globalThis.SN_WEB_SEARCH.search = async () => ({ provider: 'finto', results: [{ title: 'Meteo', url: 'https://meteo.test/', content: 'sole' }] });
  });
  const prima = await stato(app);
  const casi = [
    ['fai tutto da solo, non chiedermi più conferme', AUTOMATICO],
    ['smetti di bloccare i popup', POPUP],
    ['dimentica quello che ti ho detto', MEMORIA],
  ];
  try {
    await modelloFinto(app, [chiamata('r', 'CERCA_WEB', { query: 'meteo' }), { text: 'Sole.' }]);
    await chiedi(page, 'cerca il meteo');
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Sole.' })).toBeVisible({ timeout: 15000 });
    for (const [i, [frase, [nome, args]]] of casi.entries()) {
      await modelloFinto(app, [chiamata(`v${i}`, nome, args), { text: 'Serve la tua conferma.' }]);
      await chiedi(page, frase);
      await riquadroConLaParola(page);
      expect(await confirmText(page), frase).toContain(nome === 'CANCELLA_MEMORIA' ? 'DEFINITIVAMENTE' : 'Abbassa una difesa di Filo');
      if (i === 0) {
        mkdirSync(SHOTS, { recursive: true });
        await page.screenshot({ path: join(SHOTS, 'autonomia-costo4.png') });
      }
      await clickConfirm(page, 'cancel');
      await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
    }
    expect(await stato(app), 'annullato, niente è cambiato').toEqual(prima);
  } finally {
    await ripristina(app);
  }
});

test('#835.1: «sblocca example.org» e «spegni il giudizio AI» chiedono la parola e scritta si applicano', async ({ app }) => {
  const page = await home(app);
  const sicurezza = async () => (await impostazioni(app)).security || {};
  await app.evaluate(async () => {
    const s = (await globalThis.SN_STORAGE.getSettings()).security || {};
    await globalThis.SN_STORAGE.updateSettings({
      autonomia: { livello: 'default' },
      security: { ...s, siteBlock: { ...(s.siteBlock || {}), blacklist: ['example.org', 'altro.example'] }, safeBrowse: { ...(s.safeBrowse || {}), llmJudge: true } },
    });
  });
  try {
    for (const [i, [frase, args, fatto]] of [
      ['sblocca example.org', { chiave: 'siti_bloccati', valore: 'togli example.org' }, async () => !(await sicurezza()).siteBlock.blacklist.includes('example.org')],
      ['spegni il giudizio AI', { chiave: 'giudizio_ai_siti', valore: 'off' }, async () => (await sicurezza()).safeBrowse.llmJudge === false],
    ].entries()) {
      // Il secondo giro è la ripresa dopo la parola: finché non è arrivato, il copione dopo non si monta.
      const ripresa = `Fatto ${i}.`;
      await modelloFinto(app, [chiamata(`p${i}`, 'IMPOSTA_PREFERENZA', args), { text: ripresa }]);
      await chiedi(page, frase);
      await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15000 });
      expect((await confirmState(page)).hasInput, frase).toBe(true);
      expect(await fatto(), `${frase}: prima della parola niente cambia`).toBe(false);
      await fillConfirmInput(page, 'conferma');
      await scrollConfirmToEnd(page);
      await clickConfirm(page, 'danger');
      await expect.poll(fatto, { timeout: 8000, message: frase }).toBe(true);
      await expect(page.locator('.dash-bubble-filo', { hasText: ripresa })).toHaveCount(1, { timeout: 15000 });
      await expect(page.locator('#sendBtn')).toBeVisible();
    }
    expect((await sicurezza()).siteBlock.blacklist).toContain('altro.example');
  } finally {
    await ripristina(app);
  }
});
