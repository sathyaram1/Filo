// #1256.1 — dopo «Importa dati» la pagina dei mazzi, le Opzioni e le Preferenze già aperte mostrano subito quello che
// il backup ha portato (un mazzo in più, la sua disposizione, le chat, la spesa del mese più alta, le impostazioni), e la
// pagina dei mazzi, salvando la sua disposizione, parte dai dati nuovi invece di riscrivere quelli che aveva in memoria.

import { test, expect } from './fixtures/electron.mjs';
import { clickConfirm, confirmText } from './helpers/confirm.mjs';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from './helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const { buildExportZip } = require('../src/main/services/exportData.js');

const leggi = (app, chiave) => app.evaluate(async (_e, k) => (await globalThis.chrome.storage.local.get(k))[k], chiave);

// Il backup passa dal pulsante della pagina Sicurezza, con la finestra del sistema che sceglie lo zip.
async function importa(app, openTab, contenuto) {
  const zip = join(cartellaTemporanea('filo-imp-aperte-'), 'backup.zip');
  writeFileSync(zip, buildExportZip(contenuto));
  const sicurezza = await openTab('filo://security/security.html');
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, zip);
  await sicurezza.locator('#sec-import-btn').scrollIntoViewIfNeeded();
  await sicurezza.locator('#sec-import-btn').click();
  await expect.poll(() => confirmText(sicurezza), { timeout: 15_000 }).toContain('backup.zip');
  await clickConfirm(sicurezza, 'ok');
}

const PAGINA_CON_CAMPO = '<!doctype html><html><head><title>Scrivi</title></head><body style="padding:24px">'
  + '<form method="post"><textarea name="messaggio" id="messaggio" style="width:420px;height:120px"></textarea></form></body></html>';
const campiTenuti = (app) => app.evaluate(async () => {
  const rq = process.mainModule.require;
  return (await rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js')).stato()).campi;
});

test('la chat del mazzo aperto e quella di un altro mazzo mostrano i messaggi del backup senza riaprire (#1689.1)', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const mazzi = await openTab('filo://decks/decks.html');
  const nuovo = async () => {
    const prima = ((await leggi(app, 'decks')) || []).length;
    await mazzi.click('#newDeck');
    await expect(mazzi.locator('#screenBuilder')).toBeVisible();
    await expect.poll(async () => ((await leggi(app, 'decks')) || []).length).toBe(prima + 1);
    const id = await mazzi.evaluate(() => decodeURIComponent(location.hash.split('/').pop()));
    await mazzi.evaluate(() => { location.hash = '#/'; });
    await expect(mazzi.locator('#screenLibrary')).toBeVisible();
    return id;
  };
  const altro = await nuovo();
  const aperto = await nuovo();
  await app.evaluate(async (_e, id) => {
    await globalThis.SN_DECK_CHATS_SVC.edit(id, { op: 'append', messages: [{ who: 'user', text: 'la mia domanda' }] });
  }, aperto);
  await mazzi.reload();
  // L'altro mazzo si apre per primo: la sua chat (vuota) resta nella memoria della pagina.
  await mazzi.locator(`#screenLibrary .sn-card[data-deck-id="${altro}"]`).click();
  await expect(mazzi.locator('#screenBuilder')).toBeVisible();
  await mazzi.evaluate(() => { location.hash = '#/'; });
  await mazzi.locator(`#screenLibrary .sn-card[data-deck-id="${aperto}"]`).click();
  await expect(mazzi.locator('.dk-msg-user')).toHaveText(['la mia domanda']);
  console.log('DEBUG0', JSON.stringify(await leggi(app, 'deckChats')));

  await importa(app, openTab, { deckChats: {
    [aperto]: [{ who: 'user', text: 'domanda dal backup' }],
    [altro]: [{ who: 'user', text: 'domanda sull\'altro mazzo' }],
  } });

  await mazzi.bringToFront();
  await mazzi.waitForTimeout(2000);
  console.log('DEBUG', JSON.stringify(await leggi(app, 'deckChats')), await mazzi.evaluate(() => [location.href, document.getElementById('screenBuilder').hidden, document.querySelectorAll('.dk-msg').length]).catch((e) => String(e).slice(0, 400)));
  await expect(mazzi.locator('.dk-msg-user')).toHaveText(['la mia domanda', 'domanda dal backup'], { timeout: 10_000 });
  await mazzi.screenshot({ path: 'tests/.shots/import-pagine-aperte-chat-mazzo.png' });
  await mazzi.evaluate((id) => { location.hash = `#/deck/${id}`; }, altro);
  await expect(mazzi.locator('.dk-msg-user')).toHaveText(['domanda sull\'altro mazzo'], { timeout: 10_000 });
});

test('le Preferenze aperte mostrano le impostazioni del backup e quello che ne dipende: testo dei campi e cartelle dei documenti', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const sito = await testServer.openReady(openTab, PAGINA_CON_CAMPO);
  await sito.locator('#messaggio').click();
  await sito.keyboard.type('testo da tenere');
  await expect.poll(() => campiTenuti(app), { timeout: 8000 }).toBe(1);

  const pref = await openTab('filo://preferences/preferences.html');
  await expect(pref.locator('#testoCampiStato')).toHaveText('Un campo in una pagina');
  await expect(pref.locator('#testoCampiAttivo')).toBeChecked();
  const cartella = cartellaTemporanea('filo-imp-documenti-');
  const riga = pref.locator(`#documentiCartelle .mem-riga[data-cartella="${cartella.replace(/\\/g, '\\\\')}"]`);
  await expect(riga).toHaveCount(0);

  await importa(app, openTab, { settings: { testoDeiCampi: { attivo: false }, documenti: { cartelle: ['documenti', cartella] } } });

  await pref.bringToFront();
  await expect(pref.locator('#testoCampiAttivo')).not.toBeChecked({ timeout: 10_000 });
  await expect(pref.locator('#testoCampiStato')).toHaveText('Nessun testo conservato', { timeout: 10_000 });
  await expect(riga).toBeVisible();
  expect(await campiTenuti(app)).toBe(0);
});

test('un backup con un mazzo, la sua disposizione e una spesa più alta: le pagine aperte li mostrano e non li riscrivono', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const mese = new Date().toISOString().slice(0, 7);

  // Un mazzo mio, nella pagina dei mazzi aperta sulla libreria.
  const mazzi = await openTab('filo://decks/decks.html');
  await mazzi.click('#newDeck');
  await expect(mazzi.locator('#screenBuilder')).toBeVisible();
  await expect.poll(async () => ((await leggi(app, 'decks')) || []).length).toBe(1);
  const [mio] = await leggi(app, 'decks');
  await mazzi.evaluate(() => { location.hash = '#/'; });
  await expect(mazzi.locator('#screenLibrary .sn-card[data-deck-id]')).toHaveCount(1);

  const opzioni = await openTab('filo://options/options.html');
  await expect(opzioni.locator('#spentBox')).toHaveText('€0.0000', { timeout: 10_000 });

  const delBackup = { ...mio, id: 'mazzo-del-backup', nome: 'Mazzo del backup' };
  const dir = cartellaTemporanea('filo-imp-aperte-');
  const zip = join(dir, 'aperte.zip');
  writeFileSync(zip, buildExportZip({
    decks: [delBackup],
    decksUi: { leftW: 420, rightW: 300, module: 'default' },
    costs: { months: { [mese]: { totalEur: 20, chiaveEur: 12.5, byAction: {}, byProvider: {} } } },
  }));

  const sicurezza = await openTab('filo://security/security.html');
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, zip);
  await sicurezza.locator('#sec-import-btn').scrollIntoViewIfNeeded();
  await sicurezza.locator('#sec-import-btn').click();
  await expect.poll(() => confirmText(sicurezza), { timeout: 15_000 }).toContain('aperte.zip');
  const t0 = Date.now();
  await clickConfirm(sicurezza, 'ok');

  // Senza riaprire: la spesa unita e il mazzo del backup.
  await expect(opzioni.locator('#spentBox')).toHaveText('€12.5000', { timeout: 10_000 });
  await expect(mazzi.locator('#screenLibrary .sn-card[data-deck-id="mazzo-del-backup"]')).toHaveText(/Mazzo del backup/, { timeout: 10_000 });
  console.log(`[misura] importazione visibile nelle pagine aperte in ${Date.now() - t0} ms`);
  await mazzi.bringToFront();
  await mazzi.screenshot({ path: 'tests/.shots/import-pagine-aperte-mazzi.png' });

  // Il banco di lavoro usa la disposizione arrivata, e salvandola parte da lì: il lato destro del backup resta.
  await mazzi.locator(`#screenLibrary .sn-card[data-deck-id="${mio.id}"]`).click();
  await expect(mazzi.locator('#screenBuilder')).toBeVisible();
  await expect.poll(() => mazzi.evaluate(() => document.getElementById('builderGrid').style.gridTemplateColumns)).toMatch(/^420px/);
  const box = await mazzi.locator('#dividerLeft').boundingBox();
  await mazzi.mouse.move(box.x + box.width / 2, box.y + 40);
  await mazzi.mouse.down();
  await mazzi.mouse.move(box.x + box.width / 2 + 10, box.y + 40, { steps: 3 });
  await mazzi.mouse.up();
  await expect.poll(async () => (await leggi(app, 'decksUi'))?.leftW).toBeGreaterThan(420);
  expect((await leggi(app, 'decksUi')).rightW, 'la disposizione del backup non torna quella che la pagina aveva in memoria').toBe(300);
  expect(((await leggi(app, 'decks')) || []).map((d) => d.id).sort()).toEqual([mio.id, 'mazzo-del-backup'].sort());
});
