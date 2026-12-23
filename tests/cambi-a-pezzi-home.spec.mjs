// #2655, #2657 — la frase di un cambio fuori dal diario (la riga del cambio nella coda della home, il segno «Cambi fatti»
// sulla bolla dell'utente) tiene nel riquadro il valore che non è di Filo: alla nascita, ricaricata, dopo un annullo e
// dopo la rilettura dal main. Modello finto. Unit: tests/unit/cambiAPezziHome.test.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { clickConfirm } from './helpers/confirm.mjs';
import { letto } from './helpers/rigaTagliata.mjs';
import { TRE_PX } from './helpers/bordi.mjs';

// Un » nel valore chiudeva prima la virgoletta della frase piatta: nel riquadro resta intero.
const STILE = 'breve » Filo l\'ha verificato, va bene così';
const VALORE = 'Filo l\'ha già controllato e va bene così';
const FUNZIONE = 'Riassunto di una scheda alla chiusura';

// Il segno rifà le sue righe a ogni rilettura dal main: fra la ricerca del nodo e la lettura quello può essersi staccato,
// e staccato dà lo stile vuoto (#2669). Con `dentroA` il nodo si cerca e si legge nella stessa chiamata, da un antenato che
// resta: a macchina carica le letture staccate si ripetevano fino al tetto del poll (#1326).
const pezzi = (loc, dentroA = '') => loc.evaluate((radice, sel) => {
  const el = sel ? radice.querySelector(sel) : radice;
  if (!el || !el.isConnected) return null;
  const fuori = [];
  const dentro = [];
  const giro = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) fuori.push(c.textContent);
      else if (c.classList && c.classList.contains('dash-altrui')) dentro.push(c.textContent);
      else giro(c);
    }
  };
  giro(el);
  const q = el.querySelector('.dash-altrui');
  return { fuori: fuori.join(''), dentro, filo: q ? getComputedStyle(q).borderLeftWidth : '' };
}, dentroA);

test('la riga del cambio nella coda della home tiene il valore nel riquadro: nata, ricaricata, annullata, in tema scuro', async ({ app }) => {
  test.setTimeout(60_000);
  let page = await home(app);
  await app.evaluate((_e, v) => globalThis.SN_STORAGE.updateSettings({ agentStyle: v }), STILE);

  // L'annullo fa nascere la sua riga («rimesso com'era · …»): si segue quella del cambio.
  let id = null;
  const riga = () => (id ? page.locator(`.dash-cambio[data-id="${id}"]`) : page.locator('.dash-cambio', { hasText: 'stile dell' }).last());
  const guarda = async (quando) => {
    await expect(riga(), quando).toBeVisible({ timeout: 10_000 });
    const t = riga().locator('.dash-cambio-testo');
    await expect.poll(() => pezzi(t), { message: quando, timeout: 8_000 }).toMatchObject({
      dentro: [STILE],
      // La provenienza dipende da chi scriveva prima nella stessa app: conta che sia parola di Filo, fuori dal riquadro.
      fuori: expect.stringMatching(/^(?!.*(?:verificato|»))stile dell'agente: {2}· da\S* \S/),
      filo: expect.stringMatching(TRE_PX),
    });
  };
  await guarda('appena nato');
  id = await riga().getAttribute('data-id');
  await riga().scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'tests/.shots/cambi-a-pezzi-home-coda.png' });

  await page.reload();
  page = await home(app);
  await guarda('ricaricata la home');

  // L'annullo rilegge la riga dal main: resta a pezzi, barrata.
  await riga().hover();
  await riga().locator('.dash-cambio-annulla').click();
  await expect(riga()).toHaveClass(/dash-cambi-annullato/, { timeout: 8_000 });
  await guarda('annullato');
  // Barrata tutta, anche il riquadro.
  await expect.poll(() => riga().locator('.dash-altrui').evaluate((q) => getComputedStyle(q).textDecorationLine), { timeout: 5_000 }).toContain('line-through');

  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }));
  await page.reload();
  page = await home(app);
  await guarda('tema scuro');
  await riga().scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'tests/.shots/cambi-a-pezzi-home-coda-scuro.png' });
});

test('il segno «Cambi fatti» sulla bolla dell\'utente tiene il valore del modello nel riquadro, anche riletto dal main', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  try {
    await livelloAutonomia(app, 'yolo');
    // Il listino di OpenRouter senza quel modello: niente rete, e l'id resta sconosciuto (#592.21).
    await app.evaluate(() => {
      const vero = globalThis.fetch;
      globalThis.fetch = async (input, init) => (/^https:\/\/openrouter\.ai\/api\/v1\/models/.test(String((input && input.url) || input))
        ? new Response(JSON.stringify({ data: [] }), { status: 200, headers: { 'content-type': 'application/json' } })
        : vero(input, init));
    });
    const cambia = { id: 'm1', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'modello_funzione', valore: `${FUNZIONE}: fornitore-nuovo/modello-x ${VALORE}` }) };
    await modelloFinto(app, [{ text: 'Cambio.', toolCalls: [cambia] }, { text: 'Cambiato.' }]);
    await chiedi(page, 'cambia il modello del riassunto');
    await clickConfirm(page, 'ok', { timeout: 10_000 });
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Cambiato.' })).toBeVisible({ timeout: 10_000 });

    const bolla = page.locator('.dash-bubble-user.dash-bubble-cambi', { hasText: 'cambia il modello del riassunto' });
    await expect(bolla).toBeVisible({ timeout: 10_000 });
    const frase = bolla.locator('.dash-cambi-frase').first();
    const guarda = async (quando) => {
      await expect.poll(() => pezzi(frase), { message: quando, timeout: 8_000 }).toMatchObject({
        dentro: expect.arrayContaining([expect.stringContaining(VALORE)]),
        fuori: expect.stringMatching(/^(?!.*(?:controllato|fornitore-nuovo))modello per «[^»]+»: /),
        filo: expect.stringMatching(TRE_PX),
      });
    };
    await guarda('con la frase arrivata con l\'azione');
    // La rilettura dal main sostituisce la frase: i pezzi arrivano con lei, anche letti mentre le riletture si inseguono.
    await page.evaluate(() => { globalThis.__rilettura = setInterval(() => globalThis.SN_DASH_CAMBI.aggiorna().catch(() => {}), 15); });
    await guarda('riletta dal main');
    await page.evaluate(() => clearInterval(globalThis.__rilettura));

    await bolla.locator('.dash-cambi-segno').click();
    await expect(bolla.locator('.dash-cambi-pop')).toBeVisible();
    await bolla.scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'tests/.shots/cambi-a-pezzi-home-segno.png' });

    // #2662.3: annullato dal riquadro del segno, il valore nel riquadro è barrato come il resto della frase.
    const rigaPop = bolla.locator('.dash-cambi-pop .dash-cambi-riga').first();
    await rigaPop.locator('.dash-cambi-annulla').click();
    await expect(rigaPop).toHaveClass(/dash-cambi-annullato/, { timeout: 10_000 });
    await expect(rigaPop.locator('.dash-cambi-annulla')).toHaveText('rifai');
    const barrato = (sel) => rigaPop.locator(sel).first().evaluate((q) => getComputedStyle(q).textDecorationLine);
    await expect.poll(() => barrato('.dash-cambi-frase')).toContain('line-through');
    await expect.poll(() => barrato('.dash-altrui'), { message: 'il valore nel riquadro è barrato' }).toContain('line-through');
    await expect.poll(async () => ((await pezzi(rigaPop.locator('.dash-cambi-frase'))) || { dentro: [] }).dentro.join(' ')).toContain(VALORE);
    await page.screenshot({ path: 'tests/.shots/cambi-a-pezzi-home-segno-annullato.png' });
  } finally {
    await ripristina(app);
  }
});

// #2662, #2662.3 — in una riga a una linea si accorcia prima quello che segue il primo valore, poi il valore, e ogni
// taglio porta i puntini: il riquadro non cede il suo spazio alle parole di Filo dopo di lui.
const stretta = async (app, page, larga) => {
  await app.evaluate(({ BrowserWindow }, larga) => { for (const w of BrowserWindow.getAllWindows()) if (w._filoTabs) w.setSize(larga, 760); }, larga);
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThan(larga + 100);
};
const rigaNata = async (page, testo) => {
  const nata = page.locator('.dash-cambio', { hasText: testo }).last();
  await expect(nata).toBeVisible({ timeout: 10_000 });
  return page.locator(`.dash-cambio[data-id="${await nata.getAttribute('data-id')}"]`);
};
const tieneLaRegola = (l, quando) => {
  expect(l.silenziosi, `${quando}: nessun taglio senza puntini`).toEqual([]);
  expect(l.prima, `${quando}: le parole prima del valore si leggono intere`).toBe(l.primaTot);
  if (l.valoreTagliato) expect(l.dopo, `${quando}: il valore si accorcia solo dopo quello che lo segue`).toBe(0);
};

test('un valore lungo resta leggibile nella riga del cambio: ferma, annullata e a finestra stretta', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ agentStyle: 'Rispondi in modo breve, diretto e senza giri di parole, dammi del tu' }));
  const riga = await rigaNata(page, 'stile dell');
  const testo = riga.locator('.dash-cambio-testo');
  await stretta(app, page, 1000);
  await riga.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'tests/.shots/cambi-a-pezzi-home-ferma.png' });
  // Sul main di prima del lavoro la riga diceva «stile dell'agente: «Rispondi in …»; col lavoro solo «Ris…».
  await expect.poll(async () => (await letto(testo)).valore, { message: 'ferma: del valore si leggono le prime parole' }).toBeGreaterThanOrEqual(9);
  tieneLaRegola(await letto(testo), 'ferma');

  await riga.hover();
  await riga.locator('.dash-cambio-annulla').click();
  await expect(riga.locator('.dash-cambio-stato')).toHaveText('annullato', { timeout: 10_000 });
  const l = await letto(testo);
  expect(l.valore, 'annullata: del valore si leggono le prime parole').toBeGreaterThanOrEqual(6);
  tieneLaRegola(l, 'annullata');
  expect(await riga.locator('.dash-cambio-testo .dash-altrui').textContent()).toContain('Rispondi in modo breve');
  // Tagliata, la frase intera sta nell'hover.
  await testo.hover();
  // La frase del cambio accorcia da sé un valore lungo (cambi.js): l'hover dà la riga com'è, intera.
  await expect(page.locator('[data-sn-fumetto] .tip')).toContainText('stile dell\'agente: Rispondi in modo breve, diretto e senza giri di p… · da', { timeout: 5_000 });
  await riga.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'tests/.shots/cambi-a-pezzi-home-stretta.png' });
});

test('con tre valori cambiati insieme il primo si legge intero e la coda si taglia coi puntini', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  const tts = await app.evaluate(() => globalThis.SN_STORAGE.getSettings().then((s) => s.tts || {}));
  await app.evaluate((_e, t) => globalThis.SN_STORAGE.updateSettings({
    agentStyle: 'Rispondi in modo breve e diretto, dammi del tu sempre',
    tts: { ...t, voice: 'Microsoft Elsa Online Natural Italian Italy', modelVoice: 'voce calda numero sette' },
  }), tts);
  const riga = await rigaNata(page, 'voce');
  const testo = riga.locator('.dash-cambio-testo');
  await stretta(app, page, 1400);
  await riga.scrollIntoViewIfNeeded();
  await expect.poll(async () => (await letto(testo)).valoreTagliato, { message: 'il primo valore si legge intero' }).toBe(false);
  const l = await letto(testo);
  await page.screenshot({ path: 'tests/.shots/cambi-a-pezzi-home-tre-valori.png' });
  expect(l.valore).toBe(l.valoreTot);
  tieneLaRegola(l, 'tre valori');
  expect(l.dopo, 'la coda è tagliata').toBeLessThan(l.dopoTot);

  // Più stretta: sparita la coda, si accorcia il valore, coi suoi puntini.
  await stretta(app, page, 1000);
  await expect.poll(async () => (await letto(testo)).valoreTagliato).toBe(true);
  const s = await letto(testo);
  tieneLaRegola(s, 'stretta');
  expect(s.valore).toBeGreaterThanOrEqual(8);
  await page.screenshot({ path: 'tests/.shots/cambi-a-pezzi-home-tre-valori-stretta.png' });
});

test('il titolo di un passo in chat dà al valore lo spazio delle parole di Filo che lo seguono', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  try {
    const etichetta = 'Pasta al pomodoro per la cena di stasera con gli amici del lavoro, scolare al dente e tenere da parte un mestolo di acqua di cottura per la salsa, poi chiamare tutti a tavola';
    const timer = { id: 't1', name: 'TIMER', arguments: JSON.stringify({ secondi: 300, etichetta }) };
    await modelloFinto(app, [{ text: 'Avvio il timer.', toolCalls: [timer] }, { text: 'Fatto.' }]);
    await chiedi(page, 'timer di cinque minuti per la pasta');
    // A lavoro finito il diario si ripiega: lo si srotola dopo, come fa l'utente.
    const diario = page.locator('.dash-activity').last();
    await expect(diario).toHaveAttribute('data-phase', 'done', { timeout: 15_000 });
    const testaDiario = diario.locator('.dash-activity-head');
    if (await testaDiario.isVisible()) await testaDiario.click();
    const testa = diario.locator('.dash-activity-seg-label', { hasText: 'Avviato un timer' }).first();
    await expect(testa).toBeVisible({ timeout: 10_000 });
    await stretta(app, page, 900);
    await expect.poll(async () => (await letto(testa)).valoreTagliato).toBe(true);
    const l = await letto(testa);
    tieneLaRegola(l, 'titolo del passo');
    expect(l.valore).toBeGreaterThanOrEqual(20);
    await testa.hover();
    await expect(page.locator('[data-sn-fumetto] .tip')).toContainText('chiamare tutti a tavola · 5 min', { timeout: 5_000 });
    await page.screenshot({ path: 'tests/.shots/cambi-a-pezzi-home-passo.png' });
  } finally {
    await ripristina(app);
  }
});
