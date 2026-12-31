// #534 — I mittenti e i siti fidati, dalla chat e dalle Preferenze: segnarne uno chiede «conferma» e, se in un sito ci
// scrivono in tanti, lo sconsiglia; toglierlo no. L'interruttore della lettura delle schede sta accanto agli elenchi.

import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { home, chiedi, modelloFinto, chiamateAlModello } from './helpers/chatFinta.mjs';
import { confirmText, fillConfirmInput, clickConfirm, CONFIRM_HOST } from './helpers/confirm.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');

const chiama = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });
const ultimoEsito = async (app, k) => {
  const c = await chiamateAlModello(app);
  return c[k] ? c[k].filter((m) => m.role === 'tool').map((m) => String(m.content)) : [];
};
const fiducia = (app) => app.evaluate(() => globalThis.SN_STORAGE.getRaw('filo_fiducia', null));

async function dietro(shell) {
  await shell.evaluate(async () => {
    const s = await window.filoShell.tabs.snapshot();
    await window.filoShell.tabs.activate(s.tabs.find((t) => t.url.startsWith('filo://newtab')).id);
  });
}

const BLOG = `<!doctype html><html><head><meta charset="utf-8"><title>Blog di tutti</title></head><body>
<article><p>Un articolo.</p><span class="author">Anna</span></article>
<div class="comment"><span class="author">Bruno</span> Bel post.</div>
<div class="comment"><span class="author">Carla</span> Non sono d'accordo.</div>
<textarea aria-label="Scrivi un commento"></textarea>
</body></html>`;

test('segnare fidato un sito dove scrivono in tanti: lo sconsiglia nel riquadro, si può fare lo stesso con «conferma», e si toglie senza', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  await openTab(testServer.html(BLOG, { pubblico: true }));
  await dietro(shell);
  const page = await home(app);
  await modelloFinto(app, [
    { toolCalls: [chiama('f1', 'posta', { azione: 'fidati_di', sito: 'sito-pubblico.test' })] },
    { text: 'Ti chiedo conferma.' },
  ]);
  await chiedi(page, 'considera fidato questo blog');
  const bottone = page.locator('.dash-action-btn', { hasText: 'Segnare come fidato il sito sito-pubblico.test' });
  await expect(bottone).toBeVisible({ timeout: 60_000 });
  await bottone.click();
  await expect.poll(() => confirmText(page)).toContain('Te lo sconsiglio: sito-pubblico.test ha un campo per commentare e mostra 3 autori diversi');
  expect(await confirmText(page)).toContain('Abbassa una difesa di Filo');
  expect(await confirmText(page)).not.toContain('non è reversibile');
  await fillConfirmInput(page, 'conferma');
  await clickConfirm(page, 'danger');
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  await expect.poll(async () => ((await fiducia(app)) || {}).siti || [])
    .toEqual([expect.objectContaining({ sito: 'sito-pubblico.test', via: 'chat' })]);

  // «Di chi ti fidi?» si chiede anche in chat.
  await modelloFinto(app, [
    { toolCalls: [chiama('f3', 'posta', { azione: 'fidati' })] },
    { text: 'Ecco di chi mi fido.' },
  ]);
  await chiedi(page, 'di chi ti fidi?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ecco di chi mi fido.' })).toBeVisible({ timeout: 60_000 });
  const elenco = (await ultimoEsito(app, 1)).join('\n');
  expect(elenco).toContain('Siti fidati (1)');
  expect(elenco).toContain('- sito-pubblico.test (segnato in chat)');
  expect(elenco).toContain('Mittenti fidati: nessuno.');
  // Anche chi passa dalle impostazioni li trova: gli elenchi sono voci come le altre, tenute fuori dalle impostazioni.
  await modelloFinto(app, [
    { toolCalls: [chiama('f4', 'impostazioni', { azione: 'leggi', cerca: 'siti fidati' })] },
    { text: 'Letto.' },
  ]);
  await chiedi(page, 'quali siti fidati ho?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Letto.' })).toBeVisible({ timeout: 60_000 });
  expect((await ultimoEsito(app, 1)).join('\n')).toMatch(/siti fidati \(pagine lette dalle schede aperte\)[^\n]*sito-pubblico\.test \(segnato in chat\)/);

  await modelloFinto(app, [
    { toolCalls: [chiama('f2', 'posta', { azione: 'non_fidarti', sito: 'sito-pubblico.test' })] },
    { text: 'Tolto.' },
  ]);
  await chiedi(page, 'non fidarti più di quel blog');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Tolto.' })).toBeVisible({ timeout: 60_000 });
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  expect((await fiducia(app)).siti).toEqual([]);
});

test('un mittente si segna per indirizzo, mai per nome: col solo nome Filo non segna niente', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await modelloFinto(app, [
    { toolCalls: [chiama('m1', 'posta', { azione: 'fidati_di', mittente: 'Marco' })] },
    { text: 'Mi serve il suo indirizzo.' },
  ]);
  await chiedi(page, 'fidati di Marco');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Mi serve il suo indirizzo.' })).toBeVisible({ timeout: 60_000 });
  expect((await ultimoEsito(app, 1)).join('\n')).toContain('non è un indirizzo email');
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
});

test('Preferenze: l\'interruttore è acceso e spiegato; aggiungere un fidato vuole «conferma», toglierlo no', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.setRaw('filo_fiducia', { mittenti: [{ indirizzo: 'marco@uni.it', via: 'inviati', dal: 1 }], siti: [] });
  });
  const page = await openTab('filo://preferences/');
  await page.waitForLoadState('domcontentloaded');
  const sezione = page.locator('#sec-schede');
  await expect(sezione.locator('#schedeLeggere')).toBeChecked();
  await expect(sezione).toContainText('le rileggi e le mandi tu');
  await expect(sezione.locator('#fidatiMittenti')).toContainText('marco@uni.it');
  await expect(sezione.locator('#fidatiMittenti')).toContainText('dagli Inviati');
  await expect(sezione.locator('#fidatiMittentiConto')).toHaveText('(1)');

  // Aggiungere: il riquadro chiede di scrivere «conferma».
  await sezione.locator('#fidatiMittenteNuovo').fill('Luca <Luca@Example.org>');
  await sezione.locator('#fidatiMittenteForm button').click();
  await expect.poll(() => confirmText(page)).toContain('Le mail di luca@example.org non conteranno più come scritte da uno sconosciuto');
  await page.screenshot({ path: join(SHOTS, 'preferenze-fidati-conferma.png') });
  await fillConfirmInput(page, 'conferma');
  await clickConfirm(page, 'danger');
  await expect(sezione.locator('#fidatiMittenti')).toContainText('luca@example.org');
  await expect(sezione.locator('#fidatiMittenti')).toContainText('aggiunto qui');

  // Un indirizzo storto non apre niente: lo dice sotto il campo.
  await sezione.locator('#fidatiMittenteNuovo').fill('marco');
  await sezione.locator('#fidatiMittenteForm button').click();
  await expect(sezione.locator('#fidatiMittenteErrore')).toHaveText('Non è un indirizzo email.');
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);

  // Un sito di molti autori: il riquadro lo sconsiglia, ma lascia scegliere.
  await sezione.locator('#fidatiSitoNuovo').fill('https://www.reddit.com/r/italy');
  await sezione.locator('#fidatiSitoForm button').click();
  await expect.poll(() => confirmText(page)).toContain('Te lo sconsiglio: reddit.com è un sito dove pubblica chiunque');
  await clickConfirm(page, 'cancel');
  await expect(sezione.locator('#fidatiSiti')).toContainText('Nessun sito fidato');

  // Togliere: un clic, nessun riquadro.
  const riga = sezione.locator('#fidatiMittenti .mem-riga', { hasText: 'marco@uni.it' });
  await riga.hover();
  await riga.locator('.mem-via').click();
  await expect(sezione.locator('#fidatiMittenti')).not.toContainText('marco@uni.it');
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  const fid = await fiducia(app);
  expect(fid.mittenti.map((m) => m.indirizzo)).toEqual(['luca@example.org']);
  expect(fid.tolti).toEqual(['marco@uni.it']);

  // L'interruttore si spegne da qui, senza riquadri.
  await sezione.locator('#schedeLeggere').uncheck();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).schedeAperte)).toEqual({ leggere: false });
  await sezione.scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(SHOTS, 'preferenze-schede-aperte.png') });
  await page.locator('#theme').selectOption('dark');
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.snTheme)).toBe('dark');
  await sezione.scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(SHOTS, 'preferenze-schede-aperte-scuro.png') });
});
