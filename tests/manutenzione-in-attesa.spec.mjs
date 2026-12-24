// #2825 — col server in sola lettura quello che l'utente ha scritto aspetta e parte da solo quando l'interruttore si
// spegne: il feedback dal riquadro, quello confermato in chat, la risposta e il consiglio in Gestione, «Ancora rotto?».
// Finti: la rete verso Firestore e le funzioni (dentro il main) e l'accesso Google. Code, riquadri e handler sono veri.

import { test, expect } from './fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm } from './helpers/confirm.mjs';
import { MANAGE, PRATICHE, RIFERIMENTI, domanda, mainFinto, aspettaAvvio } from './helpers/gestioneMainFinto.mjs';

// Il server com'è con l'interruttore: acceso le regole danno 403 a ogni scrittura e le funzioni 503 col motivo.
async function serverFinto(app, { acceso }) {
  await app.evaluate((_e, { acceso }) => {
    const s = globalThis.__server = { acceso, feedback: [], chiesto: 0, respinti: 0, risposte: [], riaperture: [], rifiuta: '' };
    const vera = globalThis.fetch;
    const j = (status, corpo) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
    globalThis.fetch = async (input, init = {}) => {
      const u = String((input && input.url) || input);
      if (u.includes('firestore.googleapis.com')) {
        const scrive = init.method === 'PATCH' || u.includes(':commit');
        if (u.includes('config/manutenzione')) s.chiesto += 1;
        if (u.includes('config/manutenzione')) return j(200, { fields: { attivo: { booleanValue: s.acceso } } });
        if (scrive && s.acceso && u.includes(':commit')) s.respinti += 1;
        if (scrive && s.acceso) return j(403, { error: { status: 'PERMISSION_DENIED', message: 'Missing or insufficient permissions.' } });
        if (u.includes('/counters/')) return j(200, { fields: { value: { integerValue: '2900' } }, updateTime: '2026-12-24T00:00:00Z' });
        if (u.includes(':commit')) {
          const w = JSON.parse(init.body).writes[0];
          s.feedback.push({ id: w.update.name.split('/').pop(), name: w.update.fields.name.stringValue, seq: (w.update.fields.seq || {}).integerValue });
          return j(200, { writeResults: [{}] });
        }
        return j(404, { error: { status: 'NOT_FOUND', message: 'Document not found.' } });
      }
      if (/\/ownerDomande$/.test(u)) {
        if (s.acceso) return j(503, { error: { status: 'UNAVAILABLE', message: globalThis.SN_MANUTENZIONE.FRASE, details: { reason: 'manutenzione' } } });
        const { data } = JSON.parse(init.body);
        s.risposte.push(data);
        if (s.rifiuta) return j(400, { error: { status: 'FAILED_PRECONDITION', message: s.rifiuta } });
        const passa = (id) => Object.assign((globalThis.__mgFinto.domande || []).find((x) => x.id === id), { stato: 'in_lavorazione', modificataIl: Date.now() });
        if (data.op === 'consiglio') return j(200, { result: { ok: true, esiti: data.ids.map((id) => ({ id: passa(id).id, ok: true })) } });
        return j(200, { result: { ok: true, domanda: passa(data.id) } });
      }
      if (/\/bachecaRiapri$/.test(u)) {
        if (s.acceso) return j(503, { error: { status: 'UNAVAILABLE', message: globalThis.SN_MANUTENZIONE.FRASE, details: { reason: 'manutenzione' } } });
        s.riaperture.push(JSON.parse(init.body).data);
        return j(200, { result: { ok: true, feedbackId: 'fb-figlio', num: '#1201' } });
      }
      return vera(input, init);
    };
  }, { acceso });
}
const server = (app) => app.evaluate(() => JSON.parse(JSON.stringify(globalThis.__server)));
const imposta = (app, campi) => app.evaluate((_e, c) => { Object.assign(globalThis.__server, c); }, campi);

async function paginaCoiContenuti(openTab) {
  const page = await openTab('filo://newtab/');
  await page.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1');
  return page;
}

test('il feedback del riquadro aspetta la fine della manutenzione e parte da solo, col suo titolo e il suo numero', async ({ app, openTab }) => {
  await serverFinto(app, { acceso: true });
  const page = await paginaCoiContenuti(openTab);
  await page.evaluate(() => window.SN_FEEDBACK_UI.open());
  await page.locator('.sn-fb-text').fill('La barra resta a schermo intero');
  await page.locator('.sn-fb-send').click();
  await expect(page.locator('.sn-fb-modal')).toHaveCount(0, { timeout: 20_000 });
  expect(await app.evaluate(() => globalThis.SN_FEEDBACK_OUTBOX.size())).toBe(1);
  await expect.poll(async () => (await server(app)).chiesto).toBeGreaterThan(0);
  expect((await server(app)).feedback).toEqual([]);
  await page.screenshot({ path: 'tests/.shots/manutenzione-feedback-in-attesa.png' });

  // Nessuno tocca più niente: lo manda il giro della coda, che passa almeno ogni mezzo minuto.
  await imposta(app, { acceso: false });
  await expect.poll(async () => (await server(app)).feedback.length, { timeout: 40_000 }).toBe(1);
  const { feedback: [f], respinti } = await server(app);
  // Una scheda tentata a server chiuso passa dai ripieghi: se la manutenzione finisse in mezzo nascerebbe senza titolo.
  expect(respinti).toBe(0);
  expect(f.seq).toBe('2901');
  expect(f.name).not.toBe('');
  await expect.poll(() => app.evaluate(() => globalThis.SN_FEEDBACK_OUTBOX.size())).toBe(0);
});

test('la segnalazione confermata in chat resta «in partenza» e parte da sola', async ({ app, openTab }) => {
  await serverFinto(app, { acceso: true });
  const page = await paginaCoiContenuti(openTab);
  await page.evaluate(() => window.SN_SIDEBAR.open());
  await page.evaluate(() => {
    window.__filoSidebarTest.runFiloAction({ type: 'INVIA_FEEDBACK', testo: 'La barra resta a schermo intero', titolo: 'Schermo intero' });
  });
  await expect(page.locator(CONFIRM_HOST)).toBeVisible();
  await clickConfirm(page, 'ok');
  const mie = () => app.evaluate(async () => ((await globalThis.SN_SEGNALAZIONI_MIE.elenco()) || []).map((v) => [v.stato, v.titolo]));
  await expect.poll(() => app.evaluate(() => globalThis.SN_FEEDBACK_OUTBOX.size())).toBe(1);
  await expect.poll(mie).toEqual([['in_partenza', 'Schermo intero']]);
  await imposta(app, { acceso: false });
  await expect.poll(async () => (await server(app)).feedback.map((f) => f.name), { timeout: 40_000 }).toEqual(['Schermo intero']);
  await expect.poll(mie).toEqual([['inviata', 'Schermo intero']]);
});

// La Gestione col main finto per l'elenco e quello vero per ciò che parte: `dq` è il dettaglio aperto, `apri` lo apre.
async function gestione(app, openTab, domande) {
  await mainFinto(app, { feedbacks: PRATICHE, domande, riferimenti: RIFERIMENTI });
  await serverFinto(app, { acceso: true });
  await app.evaluate(({ ipcMain }) => {
    const M = process.getBuiltinModule('module');
    const ga = M._cache[Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x))].exports;
    ga.isAdmin = () => true;
    ga.isSignedIn = () => true;
    ga.getIdToken = async () => 'tok';
    const finto = ipcMain._invokeHandlers.get('filo:message');
    ipcMain.removeHandler('filo:message');
    ipcMain.handle('filo:message', (ev, m) => (/^domanda_rispondi$|^domande_in_attesa$|^domande_consiglio$/.test(m && m.type) ? globalThis.__mgFintoOrig : finto)(ev, m));
  });
  const page = await openTab(MANAGE);
  await aspettaAvvio(page);
  await page.locator('.mg-sezione[data-sezione="domande"]').click();
  const dq = (id) => page.locator(`#mgDomandaDettaglio .mg-dq[data-id="${id}"]`);
  const apri = async (id) => { await page.locator(`#mgDomandeLista .mg-domanda[data-id="${id}"]`).click(); await expect(dq(id)).toBeVisible(); };
  return { page, dq, apri };
}
const ASPETTA = 'Il server è in manutenzione: la risposta parte da sola appena torna.';

async function neiDueTemi(page, nome) {
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-sn-theme', t), tema);
    await page.screenshot({ path: `tests/.shots/manutenzione-${nome}-${tema}.png` });
  }
}

test('la risposta a una domanda aspetta, parte da sola, e se il server la rifiuta il testo torna nel campo', async ({ app, openTab }) => {
  const { page, dq, apri } = await gestione(app, openTab, [domanda(52), domanda(53)]);
  await apri('D-52');
  await dq('D-52').locator('.mg-dq-testo').fill('Procedi così');
  await dq('D-52').locator('.mg-dq-tasti button', { hasText: 'Rispondi' }).click();
  await expect(dq('D-52').locator('.mg-dq-msg')).toHaveText(ASPETTA);
  await expect(dq('D-52').locator('.mg-dq-testo')).toHaveValue('');
  await page.screenshot({ path: 'tests/.shots/manutenzione-risposta-in-attesa.png' });
  // Né un'altra domanda aperta in mezzo né una ricarica fanno dimenticare che la risposta aspetta.
  await apri('D-53');
  await apri('D-52');
  await expect(dq('D-52').locator('.mg-dq-msg')).toHaveText(ASPETTA);
  await page.reload();
  await aspettaAvvio(page);
  await page.locator('.mg-sezione[data-sezione="domande"]').click();
  await apri('D-52');
  await expect(dq('D-52').locator('.mg-dq-msg')).toHaveText(ASPETTA);

  await imposta(app, { acceso: false });
  await expect.poll(async () => (await server(app)).risposte, { timeout: 40_000 }).toEqual([{ op: 'rispondi', id: 'D-52', testo: 'Procedi così' }]);
  await expect(dq('D-52').locator('.mg-dq-msg')).toHaveText('Mandata.');

  await imposta(app, { acceso: true, rifiuta: 'La domanda è già chiusa.' });
  await page.locator('.mg-tab[data-tab="domande"]').click();
  await apri('D-53');
  await dq('D-53').locator('.mg-dq-testo').fill('Le mie parole');
  await dq('D-53').locator('.mg-dq-tasti button', { hasText: 'Rispondi' }).click();
  await expect(dq('D-53').locator('.mg-dq-msg')).toHaveText(ASPETTA);
  await imposta(app, { acceso: false });
  await expect(dq('D-53').locator('.mg-dq-msg')).toHaveText('Non riuscito: La domanda è già chiusa.', { timeout: 40_000 });
  await expect(dq('D-53').locator('.mg-dq-testo')).toHaveValue('Le mie parole');
});
