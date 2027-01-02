// Il riquadro per chi ha segnalato (#3487): a parte e prima delle novità, solo per le risolte già nella versione in uso,
// con «Provalo» e «Non mi convince». Schede pubbliche, registro delle novità e server sono finti, nel main.

import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const CLIENT_ID = 'test-client-3487';

async function risposta(page) {
  await page.waitForFunction(() => window.__filoDashActions && window.__filoDashActions.ricompenseAvvio, null, { timeout: 0 });
  await page.evaluate(() => window.__filoDashActions.ricompenseAvvio());
}
async function laHome(app) {
  const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://newtab'), 'la home dell\'avvio non è nata');
  await risposta(page);
  return page;
}

// `novita`: il blocco della versione in uso; `vista`: l'ultima versione vista da chi guarda (di partenza, questa).
async function semina(app, schede, { novita = {}, vista = null, controllatoOra = false } = {}) {
  await app.evaluate(async ({ app }, { clientId, schede, novita, vista, controllatoOra }) => {
    await globalThis.chrome.storage.local.set({ sn_feedback_client_id: clientId });
    const H = globalThis.SN_FEEDBACK_CLIENT_ID_HASH;
    const mio = await H.hashClientId(clientId);
    const carte = [];
    for (const c of schede) {
      carte.push({ statusPublic: 'closed', subSeq: 0, createdAt: '2026-11-22T10:00:00.000Z', ...c, clientIdTag: await H.cardTag(c._id, mio) });
    }
    globalThis.SN_FEEDBACK.getManyPublic = async (ids) => carte.filter((c) => (ids || []).map(String).includes(String(c._id)));
    await globalThis.SN_FEEDBACK_MINE.scrivi({ ids: schede.map((c) => c._id), checkedAt: controllatoOra ? Date.now() : 0 });
    const PN = globalThis.SN_PATCH_NOTES;
    PN.NOTES.length = 0;
    PN.NOTES.push({ version: app.getVersion(), date: '2026-12-22', features: [], fixes: [], ...novita });
    const KEYS = globalThis.SN_CONST.STORAGE_KEYS;
    await globalThis.SN_STORAGE.setRaw(KEYS.LAST_SEEN_VERSION, vista || app.getVersion());
  }, { clientId: CLIENT_ID, schede, novita, vista, controllatoOra });
}
async function riapri(page) {
  await page.reload();
  await risposta(page);
}

// Cosa parte verso il server, senza rete.
async function ascoltaInvii(app) {
  await app.evaluate(() => {
    globalThis.__partite = [];
    globalThis.SN_FEEDBACK.encryptionUnavailable = () => '';
    globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__partite.push(p); return { id: `figlia${globalThis.__partite.length}`, seq: 900 }; };
  });
}
const partite = (app) => app.evaluate(() => globalThis.__partite);

const FATTA = { _id: 'fbFatta', status: 'done', name: 'Sfondo della home con una foto', seq: 2649, userNote: 'Grazie. Adesso la home può avere una tua foto come sfondo.\nIncollala in chat e chiedilo a Filo.' };

test('risolta: il riquadro viene prima delle novità, e «Provalo» apre la pagina dove si prova', async ({ app }) => {
  const page = await laHome(app);
  await semina(app, [FATTA], {
    vista: '0.0.1',
    novita: { features: [{ testo: 'La home prende una tua foto come sfondo.', segnalazione: 2649, apri: 'filo://options/options.html' }], punti: ['La home prende una tua foto come sfondo.'] },
  });
  await riapri(page);

  const riquadro = page.locator('#thanksOverlay');
  await expect(riquadro).toBeVisible();
  await expect(page.locator('#recapOverlay')).toHaveCount(0);
  await expect(riquadro.locator('.dash-recap-title')).toHaveText('Grazie! Il tuo feedback è stato risolto');
  await expect(riquadro.locator('.dash-thanks-item-body')).toHaveText(/tua foto come sfondo[\s\S]*chiedilo a Filo/);
  await expect(riquadro.locator('.dash-thanks-item-title span')).toHaveAttribute('title', FATTA.name);
  await expect(riquadro.getByRole('button', { name: 'Non mi convince' })).toBeVisible();
  // «Provalo» è il solo tasto pieno: il congedo è la X.
  await expect(riquadro.locator('.dash-recap-done:visible')).toHaveText(['Provalo']);
  await page.waitForTimeout(400); // fine della comparsa, per lo scatto
  await page.screenshot({ path: 'tests/.shots/risolta-provalo.png' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: 'tests/.shots/risolta-provalo-scuro.png' });

  await riquadro.getByRole('button', { name: 'Provalo' }).click();
  await aspettaFinestra(app, (w) => w.url().startsWith('filo://options'), '«Provalo» non ha aperto la pagina');
  await expect(riquadro).toHaveCount(0);
  await expect(page.locator('#recapOverlay')).toBeVisible();
});

for (const [quando, conLeNovitaAperte] of [['mentre si leggono le novità', true], ['a novità già chiuse', false]]) {
  test(`rete lenta: la risolta arriva ${quando}, esce dopo di loro e mai sopra`, async ({ app }) => {
    const page = await laHome(app);
    await semina(app, [FATTA], { vista: '0.0.1', novita: { punti: ['La home prende una tua foto come sfondo.'] } });
    await app.evaluate(() => {
      const subito = globalThis.SN_FEEDBACK.getManyPublic;
      const via = new Promise((ok) => { globalThis.__arrivaLaRisolta = ok; });
      globalThis.SN_FEEDBACK.getManyPublic = async (ids) => { await via; return subito(ids); };
    });
    await page.reload();
    const novita = page.locator('#recapOverlay');
    const riquadro = page.locator('#thanksOverlay');
    const arriva = async () => { await app.evaluate(() => globalThis.__arrivaLaRisolta()); };
    await expect(novita).toBeVisible({ timeout: 15_000 });
    await expect(riquadro).toHaveCount(0);

    if (conLeNovitaAperte) {
      await arriva();
      await page.waitForTimeout(500);
      await expect(riquadro).toHaveCount(0);
      await expect(novita).toBeVisible();
    }
    await novita.locator('.dash-recap-x').click();
    await expect(novita).toHaveCount(0);
    if (!conLeNovitaAperte) await arriva();
    await expect(riquadro).toBeVisible({ timeout: 10_000 });
    await expect(riquadro.locator('.dash-thanks-item-body')).toHaveText(/tua foto come sfondo/);
    await expect(novita).toHaveCount(0);
  });
}

test('uscita immediata: niente novità, ma chi aveva segnalato il guasto legge subito che è riparato; dopo non si richiede a ogni apertura', async ({ app }) => {
  const page = await laHome(app);
  await semina(app, [FATTA], { vista: '0.0.1', controllatoOra: true, novita: { fixes: [{ testo: 'La foto sullo sfondo si vede intera.', segnalazione: 2649 }] } });
  await riapri(page);
  const riquadro = page.locator('#thanksOverlay');
  await expect(riquadro.locator('.dash-thanks-item-body')).toHaveText(/tua foto come sfondo/);
  await riquadro.locator('.dash-recap-x').click();
  await expect(riquadro).toHaveCount(0);
  await expect(page.locator('#recapOverlay')).toHaveCount(0);
  // L'ultima versione col riquadro letto resta la 0.0.1: non deve bastare a rileggere le schede ogni volta.
  await app.evaluate(async () => {
    await globalThis.SN_FEEDBACK_MINE.segnaControllo(Date.now(), { visti: ['fbFatta'] });
    const registro = await globalThis.SN_FEEDBACK_MINE.leggi();
    await globalThis.SN_FEEDBACK_MINE.scrivi({ ...registro, ids: ['fbFatta', 'fbAperta'] });
    globalThis.__lette = 0;
    globalThis.SN_FEEDBACK.getManyPublic = async () => { globalThis.__lette += 1; return []; };
  });
  await riapri(page);
  expect(await app.evaluate(() => globalThis.__lette)).toBe(0);
});

test('«Non mi convince» senza accesso: parte una segnalazione figlia, collegata, e il testo vuoto si ferma', async ({ app }) => {
  const page = await laHome(app);
  await semina(app, [FATTA]);
  await ascoltaInvii(app);
  await riapri(page);

  const riquadro = page.locator('#thanksOverlay');
  await expect(riquadro.getByRole('button', { name: 'Provalo' })).toHaveCount(0);
  await expect(riquadro.locator('.dash-recap-footer')).toBeVisible();
  await riquadro.getByRole('button', { name: 'Non mi convince' }).click();
  const campo = riquadro.locator('textarea');
  await expect(campo).toBeFocused();
  await campo.fill('   ');
  await riquadro.getByRole('button', { name: 'Invia' }).click();
  await expect(riquadro.locator('.dash-thanks-errore')).toHaveText('Scrivi cosa non va.');
  expect(await partite(app)).toEqual([]);

  await campo.fill('La foto <b>si vede</b> tagliata a metà.');
  // Un testo a metà non si perde con Esc o con un clic fuori.
  await page.keyboard.press('Escape');
  await page.mouse.click(5, 5);
  await expect(campo).toHaveValue('La foto <b>si vede</b> tagliata a metà.');
  await page.screenshot({ path: 'tests/.shots/risolta-non-mi-convince.png' });
  await riquadro.getByRole('button', { name: 'Invia' }).click();

  await expect(riquadro.locator('.dash-thanks-item-body')).toHaveText('Inviata, collegata alla #2649.', { timeout: 15_000 });
  const p = await partite(app);
  expect(p).toHaveLength(1);
  expect(p[0].parentId).toBe('fbFatta');
  expect(p[0].text).toBe('[Riapertura #2649] La foto <b>si vede</b> tagliata a metà.');
  await riquadro.getByRole('button', { name: 'Fatto' }).click();
  await expect(riquadro).toHaveCount(0);
});

test('«Non mi convince» che non parte: lo dice, e il testo resta per riprovare', async ({ app }) => {
  const page = await laHome(app);
  await semina(app, [FATTA]);
  await ascoltaInvii(app);
  await app.evaluate(() => { globalThis.SN_FEEDBACK.encryptionUnavailable = () => 'La cifratura non è disponibile.'; });
  await riapri(page);

  const riquadro = page.locator('#thanksOverlay');
  await riquadro.getByRole('button', { name: 'Non mi convince' }).click();
  await riquadro.locator('textarea').fill('Non va ancora.');
  await riquadro.getByRole('button', { name: 'Invia' }).click();
  await expect(riquadro.locator('.dash-thanks-errore')).not.toHaveText('');
  await expect(riquadro.locator('textarea')).toHaveValue('Non va ancora.');
  await app.evaluate(() => { globalThis.SN_FEEDBACK.encryptionUnavailable = () => ''; });
  await riquadro.getByRole('button', { name: 'Invia' }).click();
  await expect(riquadro.locator('.dash-thanks-item-body')).toHaveText('Inviata, collegata alla #2649.', { timeout: 15_000 });
});

test('«Non mi convince» a server in manutenzione: dice che aspetta il server, non che è partita', async ({ app }) => {
  const page = await laHome(app);
  await semina(app, [FATTA]);
  await app.evaluate(() => {
    const M = process.getBuiltinModule('module');
    const auth = M._cache[Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x))].exports;
    Object.assign(auth, { isAdmin: () => false, isSignedIn: () => true });
    globalThis.SN_MANAGE_REVIEW.canReopen = () => true;
    globalThis.SN_FEEDBACK.getPublic = async () => ({ _id: 'fbFatta', status: 'done' });
    globalThis.SN_WALLET_MAIN.haPortafoglio = () => true;
    globalThis.SN_WALLET_MAIN.chiama = async () => { throw globalThis.SN_MANUTENZIONE.errore(); };
  });
  await riapri(page);

  const riquadro = page.locator('#thanksOverlay');
  await riquadro.getByRole('button', { name: 'Non mi convince' }).click();
  await riquadro.locator('textarea').fill('Non va ancora.');
  await riquadro.getByRole('button', { name: 'Invia' }).click();
  await expect(riquadro.locator('.dash-thanks-item-body'))
    .toHaveText('Il server è in manutenzione: parte da sola appena torna, collegata alla #2649.', { timeout: 15_000 });
  await page.screenshot({ path: 'tests/.shots/risolta-manutenzione.png' });
});

test('archiviata: nessun riquadro, e «Le tue segnalazioni» la dice chiusa col motivo', async ({ app, openTab }) => {
  const page = await laHome(app);
  await semina(app, [{ _id: 'fbArchiviata', status: 'archived', name: 'Un doppione', seq: 804, userNote: '' }]);
  await riapri(page);
  await expect(page.locator('#thanksOverlay')).toHaveCount(0);

  const bacheca = await openTab('filo://board/board.html#segnalazione=804');
  const riga = bacheca.locator('.bd-mia', { hasText: 'Un doppione' });
  await expect(riga.locator('.bd-mia-stato')).toHaveText('chiusa');
  await expect(riga.locator('.bd-mia-risposta')).toHaveText('Chiusa senza modifiche.');
});

test('scritta da Filo in chat: «Avevi chiesto …: adesso si può», senza ringraziare', async ({ app }) => {
  const page = await laHome(app);
  await app.evaluate(() => globalThis.SN_SEGNALAZIONI_MIE.registra({
    id: 'fbFatta', feedbackId: 'fbFatta', testo: 'Vorrei una foto come sfondo.', titolo: 'Sfondo', stato: 'inviata', num: '2649', daFilo: true,
  }));
  await semina(app, [FATTA]);
  await riapri(page);
  const riquadro = page.locator('#thanksOverlay');
  await expect(riquadro.locator('.dash-recap-title')).toHaveText('Avevi chiesto «Sfondo della home con una foto»: adesso si può');
  await expect(riquadro.locator('.dash-recap-title')).not.toContainText('Grazie');
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/risolta-chiesta-a-filo.png' });
});

test('la correzione esce con una versione più nuova: si annuncia dopo l\'aggiornamento, senza aspettare le quattro ore', async ({ app }) => {
  const page = await laHome(app);
  await semina(app, [{ ...FATTA, resolvedInVersion: '99.0.1' }]);
  await riapri(page);
  await expect(page.locator('#thanksOverlay')).toHaveCount(0);
  const voci = await app.evaluate(() => globalThis.SN_SEGNALAZIONI_MIE.elenco());
  expect(voci[0]).toMatchObject({ stato: 'risolta', versione: '99.0.1' });

  await app.evaluate(({ app }) => { app.getVersion = () => '99.0.1'; });
  await riapri(page);
  await expect(page.locator('#thanksOverlay .dash-thanks-item-title')).toHaveText('#2649 Sfondo della home con una foto');
});

test('tasto destro sul riquadro: «Apri la segnalazione» e «Copia»', async ({ app }) => {
  const page = await laHome(app);
  await semina(app, [FATTA, { ...FATTA, _id: 'fbDue', seq: 2650, name: 'La seconda', userNote: 'Sistemata la seconda.' }]);
  await riapri(page);
  const riquadro = page.locator('#thanksOverlay');
  await expect(riquadro.locator('.dash-thanks-item')).toHaveCount(2);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/risolte-due.png' });

  await page.evaluate(() => { navigator.clipboard.writeText = async (t) => { window.__copiato = t; }; });
  const seconda = riquadro.locator('.dash-thanks-item', { hasText: 'La seconda' });
  const destro = () => seconda.locator('.dash-thanks-item-body').click({ button: 'right' });
  const menu = menuDi(page);
  await destro();
  await menu.scegli('Copia');
  await expect.poll(() => page.evaluate(() => window.__copiato)).toBe('#2650 La seconda\nSistemata la seconda.');

  await destro();
  await expect(menu.voce('Apri la segnalazione')).toBeVisible();
  await page.screenshot({ path: 'tests/.shots/risolte-tasto-destro.png' });
  // Esc e il clic fuori chiudono il menu, non il riquadro sotto.
  await page.keyboard.press('Escape');
  await expect(menu.voce('Apri la segnalazione')).toHaveCount(0);
  await expect(riquadro).toBeVisible();
  await destro();
  // A menu aperto il clic cade sullo strato che lo contiene, non sulla pagina.
  await menu.mouse.click(5, 5);
  await expect(menu.voce('Apri la segnalazione')).toHaveCount(0);
  await expect(riquadro).toBeVisible();
  await destro();
  await menu.scegli('Apri la segnalazione');
  await aspettaFinestra(app, (w) => w.url() === 'filo://board/board.html#segnalazione=2650', 'la segnalazione non si è aperta');
});
