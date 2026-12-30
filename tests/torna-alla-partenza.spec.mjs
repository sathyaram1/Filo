// «Torna alla partenza» nel tasto destro di ogni voce delle Preferenze (#3072), anche delle righe costruite da codice
// (colori, scorciatoie, autonomia, applicazioni) e degli elenchi. Le voci con un controllo: menu-pagine-impostazioni.spec.mjs.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { clickConfirm, confirmText, CONFIRM_HOST } from './helpers/confirm.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const impostazioni = (app) => app.evaluate(() => globalThis.SN_STORAGE.getSettings());
const metti = (app, s) => app.evaluate((_, x) => globalThis.SN_STORAGE.updateSettings(x), s);

async function preferenze(openTab) {
  const page = await openTab('filo://preferences/preferences.html');
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
  await expect(page.locator('#tokenCode .sn-token-row').first()).toBeAttached({ timeout: 10_000 });
  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  return page;
}
async function torna(page, dove) {
  await dove.scrollIntoViewIfNeeded();
  await dove.click({ button: 'right' });
  await expect(menuDi(page).principale).toBeVisible({ timeout: 8_000 });
  await menuDi(page).voce('Torna alla partenza').first().click();
}

// Ciò che nelle Preferenze si tocca e non è un'impostazione, o ha il suo ritorno con un altro nome.
const SENZA = [
  '#doppioToccoNuova', '#doppioToccoDove', // la bozza di una lettera nuova: il ritorno è quello dell'elenco sopra
  '#sfondoHomeFile', // «Togli lo sfondo» nel menu della sua sezione
];

test('ogni voce delle Preferenze ha «Torna alla partenza» nel tasto destro, una volta sola', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await metti(app, {
    menuDelSito: { siti: ['uno.it'] }, bluetoothPreferiti: ['00:11:22:33:44:55'], bluetoothNomi: { '00:11:22:33:44:55': 'Cuffie' },
    wifiNomi: { 'TIM-1234': 'Casa' }, bluetoothAccesiPer: { '00:11:22:33:44:55': 'niente' },
    doppioTocco: { lettere: [{ lettera: 'y', url: 'https://uno.it/' }] }, altreApp: { enabled: true, applicazioni: { Excel: 'usa' } },
    paroleBarra: { 'bollette = enel energia': 2 },
  });
  const page = await preferenze(openTab);
  await expect(page.locator('#riflessioneArgomenti input').first()).toBeAttached({ timeout: 10_000 });
  const esito = await page.evaluate((senza) => {
    const voci = (el) => (window.SN_VOCI_PAGINA || []).flatMap((f) => f(el) || []).filter((v) => v.label === 'Torna alla partenza').length;
    const tutti = [...document.querySelectorAll('section input, section select, section textarea, .mem-riga, .sn-token-row, .sc-riga')]
      .filter((el) => !senza.some((s) => el.matches(s)));
    return {
      quanti: tutti.length,
      righe: ['.mem-riga', '.sn-token-row', '.sc-riga'].map((s) => document.querySelectorAll(s).length),
      strani: tutti.map((el) => [el.id || el.outerHTML.slice(0, 90), el.closest('section')?.id || '', voci(el)]).filter(([, , n]) => n !== 1),
    };
  }, SENZA);
  expect(esito.strani).toEqual([]);
  expect(esito.quanti).toBeGreaterThan(100);
  for (const n of esito.righe) expect(n).toBeGreaterThan(3);
});

test('un colore, il colore delle schede e una scorciatoia tornano alla partenza dal tasto destro, come dal loro ↺', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  mkdirSync(SHOTS, { recursive: true });
  await metti(app, { themeTokens: { accent: '#112233' }, tabColor: { opacita_tab: 0.2 }, scorciatoie: { 'explain-selection': 'Alt+Shift+J' } });
  const page = await preferenze(openTab);
  const spiega = page.locator('.sc-riga[data-azione="explain-selection"] .sc-tasti');
  await expect(spiega).toHaveText('Alt+Shift+J');

  await page.locator('#tok-accent').scrollIntoViewIfNeeded();
  await page.locator('#tok-accent').click({ button: 'right' });
  await expect(menuDi(page).voce('Torna alla partenza')).not.toHaveCount(0, { timeout: 8_000 });
  await page.screenshot({ path: join(SHOTS, 'partenza-tasto-destro-colore.png') });
  await menuDi(page).voce('Torna alla partenza').first().click();
  await expect.poll(async () => (await impostazioni(app)).themeTokens).toEqual({});
  await expect(page.locator('#tok-accent')).not.toHaveValue('#112233');

  await torna(page, page.locator('#tabcol-opacita_tab'));
  await expect.poll(async () => (await impostazioni(app)).tabColor.opacita_tab).toBe(0.6);
  expect(await app.evaluate(() => globalThis.SN_STORAGE.getRaw(globalThis.SN_CONST.STORAGE_KEYS.SETTINGS, {}).then((s) => (s.tabColor || {}).opacita_tab)), 'la voce segue la partenza').toBeUndefined();

  await torna(page, spiega);
  await expect(spiega).toHaveText('Alt+E');
  await expect.poll(async () => (await impostazioni(app)).scorciatoie['explain-selection'] || '').toBe('');
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
});

test('l\'autonomia torna alla partenza; alzarla vuole la conferma scritta', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const livello = async () => (await impostazioni(app)).autonomia.livello;
  await metti(app, { autonomia: { livello: 'automatico' } });
  const page = await preferenze(openTab);
  const box = page.locator('label:has(#autonomia-automatico)');
  await torna(page, box);
  await expect.poll(livello).toBe('default');
  await expect(page.locator('#autonomia-default')).toBeChecked();

  await page.locator('label:has(#autonomia-conservativo)').click();
  await expect.poll(livello).toBe('conservativo');
  await torna(page, box);
  await expect.poll(() => confirmText(page)).not.toBe('');
  await clickConfirm(page, 'cancel');
  expect(await livello()).toBe('conservativo');
  await expect(page.locator('#autonomia-conservativo')).toBeChecked();
});

test('un elenco dice cosa perde coi nomi della pagina, e si svuota solo col sì', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await metti(app, {
    menuDelSito: { siti: ['uno.it', 'due.it'] }, wifiNomi: { 'TIM-1234': 'Casa' }, documenti: { cartelle: ['documenti', '/tmp/ricette'] },
  });
  const page = await preferenze(openTab);
  await torna(page, page.locator('#menuDelSitoSiti').getByText('uno.it'));
  await expect.poll(() => confirmText(page)).toContain('uno.it, due.it');
  await clickConfirm(page, 'cancel');
  expect((await impostazioni(app)).menuDelSito.siti).toEqual(['uno.it', 'due.it']);
  await torna(page, page.locator('#menuDelSitoSiti').getByText('uno.it'));
  await clickConfirm(page, 'ok');
  await expect.poll(async () => (await impostazioni(app)).menuDelSito.siti).toEqual([]);
  await expect(page.locator('#menuDelSitoSiti')).toContainText('Nessun sito');

  await torna(page, page.locator('#wifiNomi .mem-riga'));
  await expect.poll(() => confirmText(page)).toContain('Casa · TIM-1234');
  await clickConfirm(page, 'ok');
  await expect.poll(async () => (await impostazioni(app)).wifiNomi).toEqual({});
  await expect(page.locator('#wifiNomi .mem-riga')).toHaveCount(0);

  // Le cartelle di serie che erano state tolte tornano; si perde solo quella aggiunta a mano.
  await torna(page, page.locator('#documentiCartelle .mem-riga').first());
  await expect.poll(() => confirmText(page)).toMatch(/perde la voce che hai messo: ricette\./);
  await clickConfirm(page, 'ok');
  await expect.poll(async () => (await impostazioni(app)).documenti.cartelle).toEqual(['documenti', 'download', 'scrivania']);
});
