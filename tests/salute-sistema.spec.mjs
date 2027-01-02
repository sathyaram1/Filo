// #4269 — La salute del computer che chiede l'amministratore, dall'app vera coi comandi di Windows finti: un sì, il giro
// in ordine, il resoconto col riavvio, la domanda sui programmi, il BIOS a parte, gli interruttori.
// Regole: patterns/i-poteri-di-amministratore-hanno-un-elenco-chiuso.md.

import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { home } from './helpers/chatFinta.mjs';
import { homeIntera } from './helpers/tastiHome.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });

// Un Windows con un aggiornamento, il driver video, un BIOS e tre programmi: mai aperto, usato, coi dati dell'utente.
async function windowsFinto(app, { lento = 250, corrente = { batteria: true, collegata: false, livello: 80 } } = {}) {
  await homeIntera(app);
  await app.evaluate(async (_e, { lento, corrente }) => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { ...T.models }, modelRegistry: T.registry, security: { privacy: { livello: 'anticipo' } } });
    const GB = 1024 ** 3;
    const GIORNO = 86400000;
    const g = globalThis.__sis = { permessi: 0, passi: [], riavvii: 0, corrente };
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({ provider: attempts[0].provider, model: attempts[0].model, usage: { promptTokens: 1, completionTokens: 1, costUsd: 0.01 }, text: JSON.stringify({ parla: true, rari: [], avvii: [], aggressivi: [], frase: '', message: '', suggestions: [] }) });
    const programma = (id, nome, altro) => ({ id, nome, chiave: nome, ramo: 'HKLM', dove: `C:\\Program Files\\${nome}`, icona: '', togli: `"C:\\Program Files\\${nome}\\unins000.exe"`, quieto: '', dati: false, ...altro });
    globalThis.SN_SALUTE_MAIN.imposta({
      fermo: () => 600, processi: async () => [], programmi: async () => [], avvii: async () => [],
      disco: async () => ({ liberi: 90 * GB, totali: 476 * GB }),
      leggi: async () => ({
        quando: Date.now(), disco: { liberi: 90 * GB, totali: 476 * GB }, file: [], avvii: [], programmi: [],
        installati: [programma('p-opera', 'Opera'), programma('p-avast', 'Avast Free Antivirus'), programma('p-norton', 'Norton 360', { dati: true }), programma('p-word', 'Word')],
        uso: [{ nome: '{6D80}\\Word\\word.exe', quando: Date.now() }, { nome: '{6D80}\\Avast Free Antivirus\\avast.exe', quando: Date.now() - 90 * GIORNO }],
      }),
      offerte: async () => ({
        admin: true, altri: 0, predefinito: '', antivirus: { possibile: true, difesa: true, altri: [] }, video: [], pezzi: {}, nvidia: null, bios: { versione: '1.1.0', data: Date.now() - 400 * GIORNO },
        windows: [{ id: 'w-1', uid: 'u1', rev: 1, kb: '5040001', bytes: GB }],
        driver: [
          { id: 'd-1', uid: 'v1', rev: 1, classe: 'Display', fornitore: 'Intel', versione: '31.0.2.2', data: Date.now() - 30 * GIORNO, hw: 'PCI\\A', adesso: { versione: '31.0.1.1', data: Date.now() - 900 * GIORNO, fornitore: 'Intel', inf: 'oem1.inf' } },
          { id: 'b-1', uid: 'b', rev: 1, classe: 'Firmware', sistema: true, versione: '1.5.0', data: Date.now() - 20 * GIORNO, hw: '', adesso: null },
        ],
      }),
      dettagli: async (p) => p, corrente: async () => g.corrente, riavvia: async () => { g.riavvii += 1; return { ok: true }; }, avviato: () => 0, sveglio: () => () => {},
      poteri: async () => {
        g.permessi += 1;
        if (g.rifiuta) return { ok: false, causa: 'rifiutato' };
        return { ok: true, chiudi() {}, async passo({ fai, id }) {
          g.passi.push(id || fai);
          await new Promise((r) => setTimeout(r, id === 'd-1' ? Math.max(lento, 4000) : lento));
          return { ok: true, letto: true, riavvio: id === 'w-1', difesa: true, ora: { versione: '31.0.2.2', inf: 'oem2.inf' } };
        } };
      },
    });
  }, { lento, corrente });
}
const sis = (app, k) => app.evaluate((_e, k2) => globalThis.__sis[k2], k);
const bolla = (page, tipo) => page.locator(`.dash-bubble.dash-salute-${tipo}`).last();
async function dueTemi(page, nome) {
  for (const [t, coda] of [['light', ''], ['dark', '-scuro'], ['light', null]]) {
    await page.evaluate((theme) => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme } }), t);
    await expect(page.locator('html')).toHaveAttribute('data-sn-theme', t);
    if (coda !== null) await page.screenshot({ path: `${SHOTS}/sistema-${nome}${coda}.png` });
  }
}

test('un sì aggiorna Windows e il driver e toglie Opera; il riavvio si propone, Avast si chiede, il BIOS aspetta il suo sì', async ({ app }) => {
  test.setTimeout(120_000);
  await windowsFinto(app);
  const casa = await home(app);
  expect(await app.evaluate(() => globalThis.SN_SALUTE_MAIN.controlla())).toBe('detto');
  const p = bolla(casa, 'proposta');
  await expect(p).toContainText('Windows ti chiederà il permesso una volta');
  await p.locator('.filo-spiega').click();
  const riquadro = casa.locator('.filo-spiega-riquadro').last();
  await expect(riquadro.locator('.dash-salute-riga')).toContainText(['KB5040001', 'Driver della scheda video Intel', 'Opera', 'Norton 360']);
  await expect(riquadro.locator('.dash-salute-riga', { hasText: 'Driver' })).toHaveAttribute('title', /da 31\.0\.1\.1 .* a 31\.0\.2\.2/);
  await dueTemi(casa, 'proposta');
  await riquadro.locator('.dash-salute-riga', { hasText: 'Opera' }).click({ button: 'right' });
  await expect.poll(() => menuDi(casa).scritte()).toEqual(expect.arrayContaining(['Lascia questo']));
  expect(await menuDi(casa).scritte()).not.toContain('Mostra nella cartella');
  await casa.keyboard.press('Escape');
  await casa.keyboard.press('Escape');
  expect(await sis(app, 'permessi')).toBe(0);

  await p.getByRole('button', { name: 'Sistema tutto' }).click();
  await expect(p.getByRole('button', { name: 'Ferma' })).toBeVisible();
  await expect(p).toContainText('Lo schermo può diventare nero', { timeout: 10_000 });
  await dueTemi(casa, 'lavoro');
  const r = casa.locator('.dash-bubble.dash-salute-resoconto').first();
  await expect(r).toContainText('Si completa col prossimo riavvio', { timeout: 15_000 });
  expect([await sis(app, 'permessi'), await sis(app, 'passi')]).toEqual([1, ['ripristino', 'w-1', 'd-1', 'p-opera']]);
  await expect(r.getByRole('button', { name: 'Riavvia ora' })).toBeVisible();
  expect(await sis(app, 'riavvii')).toBe(0);

  // La domanda: nessuno è già scelto, e il pulsante si accende solo scegliendo.
  const d = bolla(casa, 'programmi');
  await expect(d.locator('.dash-salute-scelte input')).toHaveCount(1);
  const togli = d.getByRole('button', { name: 'Togli quelli scelti' });
  await expect(togli).toBeDisabled();
  await dueTemi(casa, 'programmi');
  await d.locator('.dash-salute-riga', { hasText: 'Avast' }).click();
  await expect(togli).toBeEnabled();
  await togli.click();
  await expect.poll(() => sis(app, 'passi')).toContain('p-avast');
  await expect(bolla(casa, 'resoconto')).toContainText('Ho tolto un programma');

  await r.locator('.filo-spiega').click();
  const righe = casa.locator('.filo-spiega-riquadro').last();
  await righe.locator('.dash-salute-riga', { hasText: 'Driver' }).click({ button: 'right' });
  await expect.poll(() => menuDi(casa).scritte()).toContain('Torna al driver di prima');
  await dueTemi(casa, 'resoconto');
  await menuDi(casa).scegli('Torna al driver di prima');
  await expect(righe.locator('.dash-salute-riga', { hasText: 'Driver' })).toContainText('tornato quello di prima');
});

test('persa la finestra di Windows, «Riprova» sul resoconto richiede il permesso e fa il lavoro', async ({ app }) => {
  await windowsFinto(app);
  const casa = await home(app);
  await app.evaluate(async () => { globalThis.__sis.rifiuta = true; await globalThis.SN_SALUTE_MAIN.proponi({ chiesto: true }); });
  await bolla(casa, 'proposta').getByRole('button', { name: 'Sistema tutto' }).click();
  const r = casa.locator('.dash-bubble.dash-salute-resoconto').first();
  await expect(r).toContainText('hai detto no al permesso', { timeout: 15_000 });
  const riprova = r.getByRole('button', { name: 'Riprova' });
  await expect(riprova).toBeVisible();
  await dueTemi(casa, 'riprova');
  await app.evaluate(() => { globalThis.__sis.rifiuta = false; });
  await riprova.click();
  await expect(r.getByRole('button', { name: 'Ferma' })).toBeVisible();
  await expect(r).toContainText('Ho installato', { timeout: 15_000 });
  await expect(r).not.toContainText('hai detto no');
  await expect(riprova).toHaveCount(0);
});

test('il BIOS: senza corrente al posto del pulsante c\'è cosa manca; collegata, «Aggiorna e riavvia» lo fa', async ({ app }) => {
  await windowsFinto(app, { lento: 800 });
  const casa = await home(app);
  await app.evaluate(() => globalThis.SN_SALUTE_MAIN.proponi({ chiesto: true, gruppo: 'bios' }));
  const b = bolla(casa, 'bios');
  await expect(b).toContainText('non va spento finché non torna il desktop');
  await expect(b).toContainText('Collega il caricatore.');
  await expect(b.locator('.dash-salute-azioni button')).toHaveCount(0);
  await b.locator('.filo-spiega').click();
  await expect(casa.locator('.filo-spiega-riquadro').last()).toContainText('il primo programma che parte');
  await dueTemi(casa, 'bios-manca');
  await casa.keyboard.press('Escape');
  await app.evaluate(() => { globalThis.__sis.corrente = { batteria: true, collegata: true, livello: 80 }; globalThis.SN_SALUTE_MAIN.guardaCorrente(); });
  await dueTemi(casa, 'bios');
  await b.click({ button: 'right' });
  await expect.poll(() => menuDi(casa).scritte()).toEqual(expect.arrayContaining(['Non adesso', 'Non propormelo più']));
  await casa.keyboard.press('Escape');
  await b.getByRole('button', { name: 'Aggiorna e riavvia' }).click();
  await expect(b).toContainText('Non spegnere il computer');
  await expect(b.locator('.dash-salute-azioni button')).toHaveCount(0);
  await expect.poll(() => sis(app, 'passi')).toEqual(['b-1']);
  await expect(bolla(casa, 'resoconto')).toContainText('Il BIOS', { timeout: 15_000 });
});

test('le Preferenze: gli interruttori valgono per la proposta dopo', async ({ app, openTab }) => {
  await windowsFinto(app);
  const casa = await home(app);
  const pref = await openTab('filo://preferences/preferences.html#sec-salute');
  await pref.evaluate(() => { for (const e of document.querySelectorAll('#sec-salute .solo-windows')) e.hidden = false; });
  await pref.locator('#saluteDriver').uncheck();
  await pref.locator('#sec-salute').scrollIntoViewIfNeeded();
  await dueTemi(pref, 'preferenze');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).salute.driver)).toBe(false);
  await pref.locator('#saluteGuarda').click();
  await expect(pref.locator('#saluteEsito')).toContainText('nella home');
  await casa.bringToFront();
  const p = bolla(casa, 'proposta');
  await expect(p).toContainText('un aggiornamento di Windows');
  await expect(p).not.toContainText('driver');
});
