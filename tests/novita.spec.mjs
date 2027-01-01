// La pagina Novità (#1956): le versioni uscite dalla più recente, da cercare per testo; il tasto destro su una riga la
// copia e apre la segnalazione da cui è nata. Ci si arriva dal menu Impostazioni, dalle Preferenze e dal recap.
// Le note del main si sostituiscono solo dove serve un esito preciso; la prima prova legge il registro vero.

import { mkdirSync } from 'node:fs';
import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const NOVITA = 'filo://novita/novita.html';
const SHOTS = 'tests/.shots';

const cmp = (a, b) => {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
};

// Tre blocchi: uno sopra la versione installata (non ancora uscito), quella installata con una riga nata dalla
// segnalazione #4242, e una vecchia.
async function noteFinte(app) {
  return app.evaluate(({ app }) => {
    const v = app.getVersion();
    const PN = globalThis.SN_PATCH_NOTES;
    PN.NOTES.length = 0;
    PN.NOTES.push(
      { version: '99.0.0', date: '2026-12-01', features: ['Riga della versione che non è ancora uscita'], fixes: [] },
      { version: v, date: '2026-10-31', features: [{ testo: 'Le novità si cercano mentre scrivi.', segnalazione: 4242 }],
        fixes: ['Il download riparte da dove si era fermato.'], punti: ['Cerca fra le novità mentre scrivi.'] },
      { version: '0.0.2', date: '2026-09-15', features: ['Le schede si riordinano per colore.'],
        fixes: ['L\'aggiornamento non chiude più le finestre aperte.'] },
    );
    return v;
  });
}

async function apriNovita(openTab, url = NOVITA) {
  const page = await openTab(url);
  await page.waitForFunction(() => document.body.dataset.pronto === '1', null, { timeout: 10_000 });
  return page;
}

const riga = (page, testo) => page.locator('.nv-riga', { hasText: testo });

test('sul registro vero: almeno due versioni dalla più recente, e una parola trova la sua riga', async ({ app, openTab }) => {
  const installata = await app.evaluate(({ app }) => app.getVersion());
  const page = await apriNovita(openTab);
  const versioni = await page.locator('.nv-versione').evaluateAll((els) => els.map((e) => e.dataset.versione));
  expect(versioni.length).toBeGreaterThanOrEqual(2);
  for (let i = 1; i < versioni.length; i++) expect(cmp(versioni[i - 1], versioni[i])).toBeGreaterThan(0);
  expect(cmp(versioni[0], installata)).toBeLessThanOrEqual(0);
  await expect(page.locator('#conta')).toHaveText(`${versioni.length} versioni`);

  await page.locator('#cerca').fill('ultima scheda chiusa');
  await expect(page.locator('#conta')).toContainText(' in ');
  const trovata = riga(page, 'riapre l\'ultima scheda chiusa');
  await expect(trovata).toBeVisible();
  await expect(trovata.locator('xpath=ancestor::section[1]')).toHaveAttribute('data-versione', '0.2.251');
  // Il filtro vuole tutte le parole, non la frase intera: il registro vero può avere altre righe con le stesse tre.
  for (const t of await page.locator('.nv-riga').allInnerTexts()) {
    for (const parola of ['ultima', 'scheda', 'chiusa']) expect(t.toLowerCase()).toContain(parola);
  }
  expect(await page.locator('.nv-riga').count()).toBeLessThan(10);
  expect(await page.evaluate(() => CSS.highlights.get('nv-trovato')?.size || 0)).toBeGreaterThan(0);
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/novita-cerca.png` });
});

test('solo le versioni uscite, la propria segnata; il filtro regge accenti e lettere sbagliate, e il vuoto ha la via d\'uscita', async ({ app, openTab }) => {
  const v = await noteFinte(app);
  const page = await apriNovita(openTab);
  await expect(page.locator('.nv-versione')).toHaveCount(2);
  await expect(page.locator('.nv-versione').first()).toHaveAttribute('data-versione', v);
  await expect(page.locator('.nv-versione').first().locator('.nv-tua')).toHaveText('installata');
  await expect(page.locator('.nv-versione').nth(1).locator('.nv-data')).toHaveText('15 settembre 2026');
  await expect(page.locator('body')).not.toContainText('non è ancora uscita');
  await expect(page.locator('.nv-versione').first().locator('.nv-gruppo-titolo')).toHaveText(['Nuove funzioni', 'Correzioni']);

  await page.locator('#cerca').fill('NOVITÀ');
  await expect(page.locator('.nv-riga')).toHaveText(['Le novità si cercano mentre scrivi.']);
  await expect(page.locator('#conta')).toHaveText('1 riga in 1 versione');

  await page.locator('#cerca').fill('agiornamento');
  await expect(page.locator('.nv-riga')).toHaveText(['L\'aggiornamento non chiude più le finestre aperte.']);
  await expect(page.locator('#avviso')).toHaveText('Nessuna riga contiene «agiornamento»: ecco quelle con «aggiornamento».');

  // Il filtro resta nell'indirizzo: ricaricando, la ricerca è ancora lì.
  await expect.poll(() => page.url()).toContain('?q=agiornamento');
  await page.reload();
  await page.waitForFunction(() => document.body.dataset.pronto === '1');
  await expect(page.locator('#cerca')).toHaveValue('agiornamento');
  await expect(page.locator('.nv-riga')).toHaveCount(1);

  await page.locator('#cerca').fill('<b>zzqqxx</b>');
  await expect(page.locator('.nv-riga')).toHaveCount(0);
  await expect(page.locator('#vuoto')).toContainText('Nessuna novità contiene «<b>zzqqxx</b>».');
  await page.locator('#togliFiltro').click();
  await expect(page.locator('.nv-riga')).toHaveCount(4);
  await expect(page.locator('#vuoto')).toBeHidden();
  await expect(page.locator('#cerca')).toBeFocused();
});

test('tasto destro su una riga: «Copia il testo» la copia; la segnalazione si apre solo se è tua, e porta alla sua riga', async ({ app, openTab }) => {
  await noteFinte(app);
  await app.evaluate(() => globalThis.SN_SEGNALAZIONI_MIE.svuota());
  const page = await apriNovita(openTab);
  await page.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1', null, { timeout: 8_000 });
  await expect(page.locator('.nv-segn')).toHaveCount(0);

  await riga(page, 'Le novità si cercano').click({ button: 'right' });
  // A icone (#2555): le due copie sono un'icona sola, e la seconda una variante nel suo menu.
  const menu = menuDi(page);
  await expect(menu.voce('Copia il testo')).toBeVisible();
  expect(await menu.haVoce('Copia tutta la versione')).toBe(true);
  expect(await menu.haVoce('Apri la tua segnalazione')).toBe(false);
  await page.keyboard.press('Escape');
  await riga(page, 'Le novità si cercano').click({ button: 'right' });
  await menu.scegli('Copia il testo');
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('Le novità si cercano mentre scrivi.');

  await riga(page, 'riordinano per colore').click({ button: 'right' });
  await menu.scegli('Copia tutta la versione');
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(
    'Filo 0.0.2 (15 settembre 2026)\n\nNuove funzioni:\n• Le schede si riordinano per colore.\n\nCorrezioni:\n'
    + '• L\'aggiornamento non chiude più le finestre aperte.');

  // Questo computer ha mandato la #4242: la riga si apre su «Le tue segnalazioni», con la segnalazione aperta.
  await app.evaluate(() => globalThis.SN_SEGNALAZIONI_MIE.registra({
    id: 'fb-4242', testo: 'Vorrei cercare fra le novità', creataIl: '2026-10-20T10:00:00Z', stato: 'inviata', num: '4242',
  }));
  // A pagina aperta: il numero compare senza ricaricare.
  await expect(page.locator('.nv-segn')).toHaveText('#4242');
  await riga(page, 'Le novità si cercano').click({ button: 'right' });
  await menuDi(page).scegli('Apri la tua segnalazione');
  const bacheca = await aspettaFinestra(app, (w) => w.url().startsWith('filo://board/board.html#segnalazione=4242'),
    'la bacheca non si è aperta sulla segnalazione');
  const sua = bacheca.locator('.bd-mia', { hasText: '#4242' });
  await expect(sua.locator('.bd-mia-testa')).toHaveAttribute('aria-expanded', 'true', { timeout: 10_000 });
  await expect(sua.locator('.bd-mia-testo')).toHaveText('Vorrei cercare fra le novità');
});

// #2270: la riga di un pacchetto porta i numeri di tutte le segnalazioni assorbite; chi ne ha mandata una la apre.
test('una riga con più segnalazioni: un numero per ognuna delle tue, e il tasto destro dice quale apre', async ({ app, openTab }) => {
  await app.evaluate(({ app }) => {
    const PN = globalThis.SN_PATCH_NOTES;
    PN.NOTES.length = 0;
    PN.NOTES.push({ version: app.getVersion(), date: '2026-11-16', features: [{ testo: 'Il menu si apre al primo clic.', segnalazione: [4242, 4343, 4444] }], fixes: [] });
    globalThis.SN_SEGNALAZIONI_MIE.svuota();
    globalThis.SN_SEGNALAZIONI_MIE.registra({ id: 'fb-4343', testo: 'Il menu non si apre', creataIl: '2026-11-01T10:00:00Z', stato: 'inviata', num: '4343' });
  });
  const page = await apriNovita(openTab);
  await page.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1', null, { timeout: 8_000 });
  const r = riga(page, 'Il menu si apre al primo clic.');
  await expect(r.locator('.nv-segn')).toHaveText(['#4343'], { timeout: 8_000 });
  await r.click({ button: 'right' });
  // `haVoce` conta e non aspetta: prima il menu dev'essere disegnato.
  await expect(menuDi(page).voce('Copia il testo')).toBeVisible();
  expect(await menuDi(page).haVoce('Apri la tua segnalazione')).toBe(true);
  await page.keyboard.press('Escape');

  await app.evaluate(() => globalThis.SN_SEGNALAZIONI_MIE.registra({ id: 'fb-4242', testo: 'Menu lento', creataIl: '2026-11-02T10:00:00Z', stato: 'inviata', num: '4242' }));
  await expect(r.locator('.nv-segn')).toHaveText(['#4242', '#4343']);
  await r.click({ button: 'right' });
  // A icone (#2555): una segnalazione è l'icona, l'altra una variante nel suo menu.
  await expect(menuDi(page).voce('Copia il testo')).toBeVisible();
  expect(await menuDi(page).haVoce('Apri la tua segnalazione #4242')).toBe(true);
  expect(await menuDi(page).haVoce('Apri la tua segnalazione #4343')).toBe(true);
  expect(await menuDi(page).haVoce('Apri la tua segnalazione #4444')).toBe(false);
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/novita-piu-segnalazioni.png` });
  await page.keyboard.press('Escape');
  await r.click({ button: 'right' });
  await menuDi(page).scegli('Apri la tua segnalazione #4343');
  await aspettaFinestra(app, (w) => w.url().startsWith('filo://board/board.html#segnalazione=4343'), 'la bacheca non si è aperta sulla #4343');
});

test('per chi gestisce i feedback, #feedback=N apre in Gestione la segnalazione con quel numero', async ({ openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => !!window.__mgTest);
  await page.evaluate(() => {
    window.__mgTest.setData([
      { _id: 'fb-a', seq: 4242, subSeq: 0, text: 'Una pagina con tutte le novità', name: 'Pagina Novità', status: 'done', createdAt: '2026-10-31T10:00:00Z' },
      { _id: 'fb-b', seq: 17, subSeq: 0, text: 'Altro', name: 'Altro', status: 'todo', createdAt: '2026-10-30T10:00:00Z' },
    ]);
    location.hash = '#feedback=4242';
  });
  await expect(page.locator('#mgDetail')).toBeVisible();
  await expect(page.locator('#mgThread')).toContainText('Una pagina con tutte le novità');
  await expect.poll(() => page.url()).not.toContain('#feedback=');
});

test('ci si arriva dal recap all\'avvio, dal menu Impostazioni e dalle Preferenze', async ({ app, shell, openTab }) => {
  await noteFinte(app);
  const home = await openTab('filo://newtab/');
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.setRaw(globalThis.SN_CONST.STORAGE_KEYS.LAST_SEEN_VERSION, '0.0.1');
  });
  await home.reload();
  await expect(home.locator('#recapOverlay')).toBeVisible();
  await home.locator('#recapTutte').click();
  await aspettaFinestra(app, (w) => w.url() === NOVITA, 'il recap non ha aperto la pagina Novità');
  await expect(home.locator('#recapOverlay')).toHaveCount(0);
  const vista = await app.evaluate(() => globalThis.SN_STORAGE.getRaw(globalThis.SN_CONST.STORAGE_KEYS.LAST_SEEN_VERSION, null));
  expect(vista).toBe(await app.evaluate(({ app }) => app.getVersion()));

  // Una pagina già aperta Filo non la duplica: la porta davanti. Si chiude, così ogni strada deve aprirla da sé.
  const inPrimoPiano = () => app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().map((w) => w._filoTabs).find(Boolean);
    const t = tm && tm.tabs.find((x) => x.id === tm.activeId);
    return t ? t.view.webContents.getURL() : '';
  });
  const chiudiNovita = () => app.evaluate(({ BrowserWindow }, url) => {
    for (const tm of BrowserWindow.getAllWindows().map((w) => w._filoTabs).filter(Boolean)) {
      for (const t of tm.tabs.filter((x) => x.view.webContents.getURL() === url)) tm.closeTab(t.id);
    }
  }, NOVITA);
  await expect.poll(inPrimoPiano).toBe(NOVITA);

  await chiudiNovita();
  await expect.poll(inPrimoPiano).not.toBe(NOVITA);
  const apriMenu = async () => {
    await shell.evaluate(() => document.getElementById('nav-settings').click());
    return aspettaFinestra(app, (w) => w.url().startsWith('data:text/html') && !w.isClosed(), 'il menu Impostazioni non si è aperto');
  };
  const voce = (popup) => popup.locator('.item', { hasText: 'Novità' });
  await voce(await apriMenu()).click();
  await expect.poll(inPrimoPiano, { message: 'il menu Impostazioni non ha aperto la pagina Novità' }).toBe(NOVITA);

  // Accanto a «Novità» c'è la versione installata, e il tasto destro la copia (#4296).
  await app.evaluate(({ clipboard }) => clipboard.writeText(''));
  const menu = await apriMenu();
  await expect(voce(menu)).toContainText(vista);
  await voce(menu).click({ button: 'right' });
  const copia = await aspettaFinestra(app, (w) => w !== menu && !w.isClosed() && w.url().startsWith('data:text/html') && decodeURIComponent(w.url()).includes('Copia la versione'), 'il tasto destro su Novità non ha aperto niente');
  await copia.locator('.item', { hasText: 'Copia la versione' }).click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(vista);

  await chiudiNovita();
  const pref = await openTab('filo://preferences/preferences.html');
  await pref.locator('#apriNovita').click();
  await expect.poll(inPrimoPiano, { message: 'le Preferenze non hanno aperto la pagina Novità' }).toBe(NOVITA);
});

// #1877.2 — le Preferenze dicono quanto resta «Copiato» con la durata scelta: la conferma di una pagina di Filo lo mantiene.
test('«Riga copiata» resta quanto dice il campo della durata in Preferenze', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  await noteFinte(app);
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { notifications: { durationSec: 10, breviSec: null, pulsanteSec: null } } }));
  const pref = await openTab('filo://preferences/preferences.html');
  await expect(pref.locator('#notifDurataEsempi')).toContainText('«Copiato» 4,4 s');
  const page = await apriNovita(openTab);
  await page.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1', null, { timeout: 8_000 });
  await expect.poll(() => page.evaluate(() => window.SN_AVVISI.durata(2200))).toBe(4400);
  // Misurata nella pagina, dal primo fotogramma con la conferma: un poll da fuori arriva fino a un secondo in ritardo.
  const misura = page.evaluate(() => new Promise((fatto) => {
    let t0 = null;
    const guarda = () => {
      const el = document.getElementById('nv-flash');
      const scritta = el && el.textContent === 'Riga copiata';
      if (scritta && t0 === null) t0 = performance.now();
      if (scritta && t0 !== null && el.style.opacity === '0' && el.style.pointerEvents === 'none') { fatto(performance.now() - t0); return; }
      requestAnimationFrame(guarda);
    };
    requestAnimationFrame(guarda);
  }));
  await riga(page, 'Le novità si cercano').click({ button: 'right' });
  await menuDi(page).scegli('Copia il testo');
  await page.mouse.move(2, 2);
  await expect(page.locator('#nv-flash')).toHaveText('Riga copiata');
  const durata = await misura;
  expect(durata, 'non i 3,2 s del tempo che la pagina si sceglieva da sola').toBeGreaterThan(3800);
  expect(durata).toBeLessThan(6500);
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { notifications: { durationSec: 5 } } }));
});
