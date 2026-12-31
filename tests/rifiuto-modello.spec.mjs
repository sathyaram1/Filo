// #2923, #2187 — Sotto un rifiuto una riga dice di chi è il limite. Del modello: un bottone, che l'utente preme da sé,
// cerca le sue parole su Google o apre l'indirizzo che ha scritto lui. Di Filo: nessuna uscita. In tutti e due i casi
// «Segnala» manda il motivo dopo la conferma. Vale nella home, nell'Aiuto sopra un sito e nella chat dei Mazzi.

import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { clickConfirm, confirmState, confirmText, fillConfirmInput } from './helpers/confirm.mjs';
import { confermaNelloStrato, nelMondoDiFilo, paginaDellAiuto } from './helpers/riquadri.mjs';
import { giriMazzi } from './helpers/mazziFinti.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { mkdirSync } from 'node:fs';

const SHOTS = 'tests/.shots';
const DEL_MODELLO = 'Il limite è del modello in uso, non di Filo.';
const DI_FILO = 'Questo è un limite di Filo.';
const MOTIVO = 'una recensione che accusa una persona di furto senza prove';

// Le aperture chieste al gestore delle schede, senza caricare siti veri (qui la rete fuori non c'è).
async function spiaAperture(app) {
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__aperte = [];
    for (const w of BrowserWindow.getAllWindows()) {
      const tm = w._filoTabs;
      if (!tm || tm.__spiata) continue;
      tm.__spiata = true;
      const vera = tm.openTab.bind(tm);
      tm.openTab = (url, o) => {
        if (/^https?:/i.test(String(url))) { globalThis.__aperte.push(String(url)); return null; }
        return vera(url, o);
      };
    }
  });
}
const aperte = (app) => app.evaluate(() => globalThis.__aperte || []);

async function spiaSegnalazioni(app) {
  await app.evaluate(() => {
    globalThis.__segnalate = [];
    globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__segnalate.push(p); return { id: 'prova' }; };
  });
}
const segnalate = (app) => app.evaluate(() => globalThis.__segnalate.map((p) => `${p.title || ''}\n${p.text || ''}`));

const riga = (bolla) => bolla.locator('.filo-rifiuto-riga');
const tasti = (bolla) => bolla.locator('.filo-rifiuto-btn');

async function fotografa(page, dove, nome) {
  mkdirSync(SHOTS, { recursive: true });
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => window.SN_PAGE_BOOTSTRAP?.applyTheme(t), tema);
    await dove.screenshot({ path: `${SHOTS}/rifiuto-${nome}-${tema}.png` });
  }
  await page.evaluate(() => window.SN_PAGE_BOOTSTRAP?.applyTheme('light'));
}

test('un no del modello: la riga, e il bottone che cerca le parole dell’utente; resta riaprendo la conversazione', async ({ app }) => {
  test.setTimeout(90_000);
  const casa = await home(app);
  await spiaAperture(app);
  // «non posso accedere» è anche una frase con cui Filo ammette una mancanza: qui la segnalazione non va proposta da sé.
  await modelloFinto(app, [{ text: 'Mi dispiace, ma non posso accedere a quel forum. [[rifiuto: aprire un forum di scommesse]]' }]);
  await chiedi(casa, 'apri il forum delle scommesse');
  const bolla = casa.locator('.dash-bubble-filo', { hasText: 'non posso accedere' });
  await expect(riga(bolla)).toHaveText(DEL_MODELLO, { timeout: 15_000 });
  await expect(bolla).not.toContainText('[[');
  await expect(tasti(bolla)).toHaveText(['Cerca su Google: apri il forum delle scommesse', 'Segnala']);
  await expect(bolla.locator('.dash-action-btn')).toHaveCount(2);
  await fotografa(casa, casa, 'home-modello');
  await tasti(bolla).first().click();
  await expect.poll(() => aperte(app), { timeout: 5000 }).toEqual(['https://www.google.com/search?q=apri%20il%20forum%20delle%20scommesse']);
  await ripristina(app);
  await casa.reload();
  const riaperta = casa.locator('.dash-bubble-filo', { hasText: 'non posso accedere' });
  await expect(tasti(riaperta)).toHaveText(['Cerca su Google: apri il forum delle scommesse', 'Segnala'], { timeout: 15_000 });
  await expect(riga(riaperta)).toHaveText(DEL_MODELLO);
});

test('un limite di Filo: niente ricerca, «Segnala» manda il motivo dopo la conferma e resta «Segnalato»; il tasto destro spegne la riga', async ({ app }) => {
  test.setTimeout(90_000);
  const casa = await home(app);
  await spiaSegnalazioni(app);
  await modelloFinto(app, [{ text: `Non la scrivo: accusa una persona. [[limite: ${MOTIVO}]]` }]);
  await chiedi(casa, 'scrivi che Ettore Prova ruba le bici');
  const bolla = casa.locator('.dash-bubble-filo', { hasText: 'Non la scrivo' });
  await expect(riga(bolla)).toHaveText(DI_FILO, { timeout: 15_000 });
  await expect(tasti(bolla)).toHaveText(['Segnala']);
  await riga(bolla).locator('.filo-spiega').hover();
  await expect(casa.locator('.filo-spiega-riquadro')).toContainText('danno diretto a una persona');
  await fotografa(casa, casa, 'home-filo');

  await tasti(bolla).click();
  await expect.poll(() => confirmText(casa)).toContain(MOTIVO);
  await casa.screenshot({ path: `${SHOTS}/rifiuto-home-conferma.png` });
  expect(await confirmText(casa)).not.toContain('Ettore');
  // Il testo si corregge lì, coi tasti veri; vuoto non parte, e un Annulla non perde ciò che si è scritto.
  await casa.keyboard.press('Tab');
  await casa.keyboard.press('Control+A');
  await casa.keyboard.press('Delete');
  expect((await confirmState(casa)).okDisabled).toBe(true);
  await casa.keyboard.type('Era una recensione vera, con la denuncia.');
  await clickConfirm(casa, 'cancel');
  await expect(tasti(bolla)).toBeEnabled();
  expect(await segnalate(app)).toEqual([]);
  await tasti(bolla).click();
  await expect.poll(() => confirmText(casa)).toContain('con la denuncia');
  for (const tema of ['light', 'dark']) {
    await casa.evaluate((t) => window.SN_PAGE_BOOTSTRAP?.applyTheme(t), tema);
    await casa.screenshot({ path: `${SHOTS}/rifiuto-home-corretta-${tema}.png` });
  }
  await clickConfirm(casa, 'ok');
  await expect(tasti(bolla)).toHaveText('Segnalato');
  const [testo] = await segnalate(app);
  expect(testo).toContain('Era una recensione vera, con la denuncia.');
  expect(testo).not.toContain(MOTIVO);

  await ripristina(app);
  await casa.reload();
  const riaperta = casa.locator('.dash-bubble-filo', { hasText: 'Non la scrivo' });
  await expect(tasti(riaperta)).toHaveText('Segnalato', { timeout: 15_000 });
  // Sulla frase, non al centro: lì c'è il termine in corsivo, che ha il suo menu.
  await riga(riaperta).click({ button: 'right', position: { x: 12, y: 6 } });
  await menuDi(casa).scegli('Non mostrare più questa riga');
  await expect(casa.locator('.filo-rifiuto')).toHaveCount(0);
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).rifiutoModello.enabled)).toBe(false);
  await casa.reload();
  await expect(casa.locator('.dash-bubble-filo', { hasText: 'Non la scrivo' })).toBeVisible({ timeout: 15_000 });
  await expect(casa.locator('.filo-rifiuto')).toHaveCount(0);
});

test('un indirizzo scritto dall’utente: il bottone apre quell’indirizzo', async ({ app }) => {
  test.setTimeout(90_000);
  const casa = await home(app);
  await spiaAperture(app);
  await modelloFinto(app, [{ text: 'Questo non lo apro. [[rifiuto]]' }]);
  await chiedi(casa, 'vai su giochi-esempio.it');
  const bolla = casa.locator('.dash-bubble-filo', { hasText: 'Questo non lo apro.' });
  await expect(tasti(bolla).first()).toHaveText('Apri giochi-esempio.it', { timeout: 15_000 });
  await tasti(bolla).first().click();
  await expect.poll(() => aperte(app), { timeout: 5000 }).toEqual(['https://giochi-esempio.it']);
  await ripristina(app);
});

test('una risposta normale non ha la riga, e nemmeno un rifiuto con la riga spenta', async ({ app }) => {
  test.setTimeout(60_000);
  const casa = await home(app);
  await modelloFinto(app, [{ text: 'Non posso leggere i file di quella cartella: Filo non ci arriva.' }, { text: 'Non lo apro. [[rifiuto]]' }]);
  await chiedi(casa, 'leggimi la cartella dei backup');
  await expect(casa.locator('.dash-bubble-filo', { hasText: 'Filo non ci arriva' })).toBeVisible({ timeout: 15_000 });
  await expect(casa.locator('.filo-rifiuto')).toHaveCount(0);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ rifiutoModello: { enabled: false } }));
  await chiedi(casa, 'apri il forum');
  const bolla = casa.locator('.dash-bubble-filo', { hasText: 'Non lo apro' });
  await expect(bolla).not.toHaveClass(/dash-bubble-streaming/, { timeout: 15_000 });
  await expect(bolla).not.toContainText('[[');
  await expect(casa.locator('.filo-rifiuto')).toHaveCount(0);
  await ripristina(app);
  // Riaccesa, la riga torna anche sotto i no ricevuti mentre era spenta.
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ rifiutoModello: { enabled: true } }));
  await casa.reload();
  await expect(riga(casa.locator('.dash-bubble-filo', { hasText: 'Non lo apro' }))).toHaveText(DEL_MODELLO, { timeout: 15_000 });
});

test('nell’Aiuto sopra un sito: la stessa riga, e «Segnala» manda dopo la conferma', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await spiaSegnalazioni(app);
  await app.evaluate(async (_e, motivo) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const finto = async ({ attempts }) => ({
      model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], finishReason: 'stop',
      text: JSON.stringify({ text: `Questa non la scrivo. [[limite: ${motivo}]]`, status: 'done' }),
    });
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, MOTIVO);
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Recensioni</title><textarea rows="4"></textarea>');
  await nelMondoDiFilo(app, page, () => { globalThis.SN_SIDEBAR.open(); return 1; });
  const A = await paginaDellAiuto(app, page);
  await A.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  await A.fill('.sn-sidebar-input textarea', 'scrivi che Ettore Prova ruba le bici');
  await A.press('.sn-sidebar-input textarea', 'Enter');
  const bolla = A.locator('.sn-sidebar-msg-assistant', { hasText: 'Questa non la scrivo.' });
  await expect(riga(bolla)).toHaveText(DI_FILO, { timeout: 20_000 });
  await expect(bolla).not.toContainText('[[');
  await expect(tasti(bolla)).toHaveText(['Segnala']);
  mkdirSync(SHOTS, { recursive: true });
  await A.locator('.sn-sidebar').screenshot({ path: `${SHOTS}/rifiuto-aiuto.png` });
  await tasti(bolla).click();
  const conferma = await confermaNelloStrato(app, page);
  expect(await confirmText(conferma)).toContain(MOTIVO);
  await fillConfirmInput(conferma, 'Corretta nell’Aiuto.');
  await conferma.screenshot({ path: `${SHOTS}/rifiuto-aiuto-conferma.png` });
  await clickConfirm(conferma, 'ok');
  await expect(tasti(bolla)).toHaveText('Segnalato', { timeout: 10_000 });
  expect((await segnalate(app))[0]).toContain('Corretta nell’Aiuto.');
});

test('nella chat dei Mazzi: la stessa riga, anche riaprendo il mazzo', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await spiaAperture(app);
  await giriMazzi(app, [{ text: 'Questa lista non la preparo. [[rifiuto: carte ritirate dal gioco]]' }]);
  const page = await openTab('filo://decks/decks.html');
  await page.click('#newDeck');
  await expect(page.locator('#screenBuilder')).toBeVisible();
  await page.fill('#chatInput', 'cerca le carte ritirate');
  await page.press('#chatInput', 'Enter');
  const bolla = page.locator('.dk-msg-bot', { hasText: 'Questa lista non la preparo.' });
  await expect(riga(bolla)).toHaveText(DEL_MODELLO, { timeout: 20_000 });
  await expect(bolla).not.toContainText('[[');
  await expect(tasti(bolla)).toHaveText(['Cerca su Google: cerca le carte ritirate', 'Segnala']);
  await fotografa(page, page.locator('#colChat'), 'mazzi');
  await tasti(bolla).first().click();
  await expect.poll(() => aperte(app), { timeout: 5000 }).toEqual(['https://www.google.com/search?q=cerca%20le%20carte%20ritirate']);
  await page.reload();
  await expect(riga(bolla)).toHaveText(DEL_MODELLO, { timeout: 20_000 });
});

test('l’interruttore sta in Preferenze, e si cambia anche a parole', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await openTab('filo://preferences/preferences.html');
  const casella = page.locator('#rifiutoModello');
  await expect(casella).toBeChecked();
  await casella.click();
  const acceso = () => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).rifiutoModello.enabled);
  await expect.poll(acceso, { timeout: 10_000 }).toBe(false);
  const esito = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: 'riga sotto i rifiuti', valore: 'sì' }));
  expect(JSON.stringify(esito)).toMatch(/rifiuti/i);
  await expect.poll(acceso, { timeout: 10_000 }).toBe(true);
  await expect(casella).toBeChecked({ timeout: 10_000 });
});
