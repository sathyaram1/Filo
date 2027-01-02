// #2825 — col server in sola lettura quello che l'utente ha scritto aspetta e parte da solo quando l'interruttore si
// spegne: il feedback dal riquadro, quello confermato in chat, la risposta e il consiglio in Gestione, «Ancora rotto?».
// Finti: la rete verso Firestore e le funzioni (dentro il main) e l'accesso Google. Code, riquadri e handler sono veri.

import { test, expect } from './fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm } from './helpers/confirm.mjs';
import { MANAGE, PRATICHE, RIFERIMENTI, domanda, mainFinto, aspettaAvvio } from './helpers/gestioneMainFinto.mjs';

// Il server com'è con l'interruttore: le scritture dirette danno sempre 403, le funzioni 503 col motivo quando è acceso.
async function serverFinto(app, { acceso }) {
  await app.evaluate((_e, { acceso }) => {
    const s = globalThis.__server = { acceso, feedback: [], respinti: 0, risposte: [], riaperture: [], rifiuta: '' };
    const vera = globalThis.fetch;
    const j = (status, corpo) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
    globalThis.fetch = async (input, init = {}) => {
      const u = String((input && input.url) || input);
      if (u.includes('firestore.googleapis.com')) {
        const scrive = init.method === 'PATCH' || u.includes(':commit');
        if (u.includes('config/manutenzione')) return j(200, { fields: { attivo: { booleanValue: s.acceso } } });
        if (scrive) return j(403, { error: { status: 'PERMISSION_DENIED', message: 'Missing or insufficient permissions.' } });
        return j(404, { error: { status: 'NOT_FOUND', message: 'Document not found.' } });
      }
      if (/\/accounts:signUp\b/.test(u)) return j(200, { idToken: 'tok-anon', refreshToken: 'r', expiresIn: '3600', localId: 'uid-installazione' });
      if (/\/feedbackSubmit$/.test(u)) {
        if (s.acceso) s.respinti += 1;
        if (s.acceso) return j(503, { error: { status: 'UNAVAILABLE', message: globalThis.SN_MANUTENZIONE.FRASE, details: { reason: 'manutenzione' } } });
        const { data } = JSON.parse(init.body);
        s.feedback.push({ id: data.id, name: data.name });
        return j(200, { result: { ok: true, stato: 'in_coda', id: data.id, num: 2901 } });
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
  await expect.poll(async () => (await server(app)).respinti).toBeGreaterThan(0);
  expect((await server(app)).feedback).toEqual([]);
  // La rete c'è: dare la colpa a lei manderebbe a controllare la connessione (#2825.1).
  await expect(page.locator('.sn-toast', { hasText: 'Il server è in manutenzione: il feedback parte da solo appena torna.' })).toBeVisible();
  await page.screenshot({ path: 'tests/.shots/manutenzione-feedback-in-attesa.png' });

  // Nessuno tocca più niente: lo manda il giro della coda, che passa almeno ogni mezzo minuto.
  await imposta(app, { acceso: false });
  await expect.poll(async () => (await server(app)).feedback.length, { timeout: 40_000 }).toBe(1);
  const { feedback: [f] } = await server(app);
  expect(f.name).not.toBe('');
  await expect.poll(() => app.evaluate(() => globalThis.SN_FEEDBACK_OUTBOX.size())).toBe(0);
  await expect.poll(() => app.evaluate(async () => ((await globalThis.SN_SEGNALAZIONI_MIE.elenco()) || []).map((v) => [v.stato, String(v.num)]))).toEqual([['inviata', '2901']]);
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

test('una risposta in attesa si rilegge e si ritira; una scelta fatta dopo si porta le parole già scritte', async ({ app, openTab }) => {
  const due = [{ testo: 'Riprendi', azione: { tipo: 'riprendi', feedbackId: 'fb-813' } }, { testo: 'Archivia', azione: { tipo: 'archivia', feedbackId: 'fb-813' } }]
    .map((o) => ({ ...o, pro: 'Costa poco.', contro: 'Si ferma.' }));
  const { page, dq, apri } = await gestione(app, openTab, [domanda(56, { opzioni: due }), domanda(57)]);
  await apri('D-56');
  const q = dq('D-56');
  const turno = q.locator('.mg-dq-turno--attesa');
  await q.locator('.mg-dq-testo').fill('Attento ai prezzi');
  await q.locator('.mg-dq-tasti button', { hasText: 'Rispondi' }).click();
  await expect(turno).toContainText('Attento ai prezzi');
  await expect(turno).toContainText('non ancora mandata');
  await neiDueTemi(page, 'risposta-riletta');

  // Il consiglio dato dopo non fa sparire le parole: parte con loro.
  await q.locator('.mg-dq-applica').click();
  await expect(turno).toContainText('opzione 1');
  await expect(turno).toContainText('Attento ai prezzi');

  // Dopo una ricarica si rilegge e si ritira ancora.
  await page.reload();
  await aspettaAvvio(page);
  await page.locator('.mg-sezione[data-sezione="domande"]').click();
  await apri('D-56');
  await expect(turno).toContainText('Attento ai prezzi');
  await turno.locator('button', { hasText: 'Ritira' }).click();
  await expect(q.locator('.mg-dq-msg')).toHaveText('Ritirata.');
  await expect(turno).toHaveCount(0);
  await expect(q.locator('.mg-dq-testo')).toHaveValue('Attento ai prezzi');
  await neiDueTemi(page, 'risposta-ritirata');

  // Un'altra risposta fa da segnale che la coda è passata: quella ritirata non è partita.
  await apri('D-57');
  await dq('D-57').locator('.mg-dq-testo').fill('Vai');
  await dq('D-57').locator('.mg-dq-tasti button', { hasText: 'Rispondi' }).click();
  await imposta(app, { acceso: false });
  await expect.poll(async () => (await server(app)).risposte, { timeout: 40_000 }).toEqual([{ op: 'rispondi', id: 'D-57', testo: 'Vai' }]);
});

test('«Applica il consiglio», su una e su più domande, aspetta e parte da solo', async ({ app, openTab }) => {
  const opzioni = [...domanda(1).opzioni, { testo: 'Archivia', pro: 'Costa niente.', contro: 'Si ferma.', azione: { tipo: 'archivia', feedbackId: 'fb-813' } }];
  const { page, dq, apri } = await gestione(app, openTab, [54, 55, 58].map((n) => domanda(n, { opzioni })));
  await apri('D-54');
  await dq('D-54').locator('.mg-dq-applica').click();
  await expect(dq('D-54').locator('.mg-dq-msg')).toHaveText(ASPETTA);
  await expect(dq('D-54').locator('.mg-dq-turno--attesa')).toContainText('il consiglio');

  for (const id of ['D-55', 'D-58']) await page.locator(`#mgDomandeLista .mg-domanda[data-id="${id}"] input[type="checkbox"]`).check();
  await page.locator('#mgDomandeConsiglioSel').click();
  const box = page.locator('#mgDomandeConferma');
  await box.locator('[data-conferma="si"]').click();
  await expect(box).toContainText('Il server è in manutenzione: questi partono da soli appena torna.');
  await expect(box).not.toContainText('Applicato');
  await neiDueTemi(page, 'consiglio-in-blocco');

  await imposta(app, { acceso: false });
  // Partono nell'ordine in cui stanno nella lista: conta che ci siano tutte, una volta sola.
  await expect.poll(async () => (await server(app)).risposte.map((r) => `${r.op} ${r.ids}`).sort(), { timeout: 40_000 })
    .toEqual(['consiglio D-54', 'consiglio D-55', 'consiglio D-58']);
});

test('«Ancora rotto?» aspetta, si ritira col testo che torna nel modulo, e parte da solo', async ({ app, openTab }) => {
  const FIX = {
    _id: 'fb-rotto', name: 'Il pulsante Condividi non risponde', status: 'done', resolvedInVersion: '0.2.70',
    seq: 91, subSeq: 0, createdAt: '2026-06-20T10:00:00Z', votes: {},
  };
  await serverFinto(app, { acceso: true });
  await app.evaluate((_e, fix) => {
    const M = process.getBuiltinModule('module');
    const modulo = (re) => M._cache[Object.keys(M._cache).find((x) => re.test(x))].exports;
    Object.assign(modulo(/auth[\\/]google-auth\.js$/), { isAdmin: () => false, isSignedIn: () => true, getUid: async () => 'uid-google', getIdToken: async () => 'tok' });
    Object.assign(modulo(/auth[\\/]anon-auth\.js$/), { getUid: async () => 'uid-installazione', getIdToken: async () => 'tok-installazione' });
    globalThis.SN_WALLET_MAIN.haPortafoglio = () => true;
    globalThis.SN_FEEDBACK.getPublic = async () => ({ ...fix });
    globalThis.SN_MANAGE_REVIEW.canReopen = () => true;
  }, FIX);
  const page = await openTab('filo://board/board.html');
  const mostra = async () => {
    await page.waitForFunction(() => window.__boardTest && window.SN_MANAGE_REVIEW);
    await page.evaluate((fix) => { window.__boardTest.setReleasedVersion('0.2.71'); window.__boardTest.setData([fix]); }, FIX);
  };
  await mostra();
  const card = page.locator('.bd-card').first();
  const attesa = card.locator('.bd-reopen-attesa');
  const mia = page.locator('.bd-mia').first();
  const TESTO = 'Premo Condividi e non si apre niente';
  await card.locator('.bd-reopen-link').click();
  await card.locator('.bd-reopen-text').fill(TESTO);
  await card.locator('.bd-reopen-actions button', { hasText: 'Invia' }).click();
  await expect(attesa).toContainText('la segnalazione parte da sola appena torna');
  await expect(mia).toContainText('Ancora rotto: Il pulsante Condividi non risponde');
  await neiDueTemi(page, 'ancora-rotto');

  // Una ricarica non la fa dimenticare, e ritirata torna nel modulo.
  await page.reload();
  await mostra();
  await attesa.locator('button', { hasText: 'Ritira' }).click();
  await expect(card.locator('.bd-reopen-text')).toHaveValue(TESTO);
  await expect(attesa).toHaveCount(0);
  await expect(page.locator('.bd-mia')).toHaveCount(0);

  await card.locator('.bd-reopen-text').fill(`${TESTO}, nemmeno da tastiera`);
  await card.locator('.bd-reopen-actions button', { hasText: 'Invia' }).click();
  await expect(attesa).toBeVisible();
  expect((await server(app)).riaperture).toEqual([]);
  await imposta(app, { acceso: false });
  await expect.poll(async () => (await server(app)).riaperture, { timeout: 40_000 }).toEqual([{ id: 'fb-rotto', text: `${TESTO}, nemmeno da tastiera` }]);
  await expect(attesa).toHaveCount(0);
  await expect(page.locator('.bd-mia')).toHaveCount(1);
  await neiDueTemi(page, 'ancora-rotto-partita');
});
