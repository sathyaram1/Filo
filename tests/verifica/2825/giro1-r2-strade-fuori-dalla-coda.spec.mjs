// #2825, giro 1: col server in manutenzione anche «Ancora rotto?» in Bacheca e «Applica il consiglio» in Gestione
// restano in attesa e partono da soli, come il feedback del riquadro e la risposta a una domanda.
// Finti: la rete verso Firestore e le funzioni, e l'accesso Google. Handler, pagine e code sono veri.

import { test, expect } from '../../fixtures/electron.mjs';
import { MANAGE, PRATICHE, RIFERIMENTI, domanda, mainFinto, aspettaAvvio } from '../../helpers/gestioneMainFinto.mjs';

const FIX = {
  _id: 'fb-rotto', name: 'Il pulsante Condividi non risponde', status: 'done', resolvedInVersion: '0.2.70',
  seq: 91, subSeq: 0, createdAt: '2026-06-20T10:00:00Z', votes: {},
};

async function serverFinto(app) {
  await app.evaluate(({ ipcMain: _ }, fix) => {
    const s = globalThis.__server = { acceso: true, feedback: [], risposte: [] };
    const vera = globalThis.fetch;
    const j = (status, corpo) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
    globalThis.fetch = async (input, init = {}) => {
      const u = String((input && input.url) || input);
      if (u.includes('firestore.googleapis.com')) {
        if (u.includes('config/manutenzione')) return j(200, { fields: { attivo: { booleanValue: s.acceso } } });
        const scrive = init.method === 'PATCH' || u.includes(':commit');
        if (scrive && s.acceso) return j(403, { error: { status: 'PERMISSION_DENIED', message: 'Missing or insufficient permissions.' } });
        if (u.includes('/counters/')) return j(200, { fields: { value: { integerValue: '2900' } }, updateTime: '2026-12-24T00:00:00Z' });
        if (u.includes(':commit')) {
          for (const w of JSON.parse(init.body).writes) {
            const f = (w.update || {}).fields || {};
            if (f.text) s.feedback.push(f.text.stringValue || 'cifrato');
          }
          return j(200, { writeResults: [{}] });
        }
        if (init.method === 'PATCH') return j(200, JSON.parse(init.body || '{}'));
        return j(404, { error: { status: 'NOT_FOUND', message: 'Document not found.' } });
      }
      if (/\/ownerDomande$/.test(u)) {
        if (s.acceso) return j(503, { error: { status: 'UNAVAILABLE', message: globalThis.SN_MANUTENZIONE.FRASE, details: { reason: 'manutenzione' } } });
        const { data } = JSON.parse(init.body);
        s.risposte.push(data);
        return j(200, { result: { ok: true, esiti: (data.ids || []).map((id) => ({ id, ok: true })) } });
      }
      return vera(input, init);
    };
    const M = process.getBuiltinModule('module');
    const ga = M._cache[Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x))].exports;
    ga.isAdmin = () => true;
    ga.isSignedIn = () => true;
    ga.getUid = async () => 'uid-owner';
    ga.getIdToken = async () => 'tok';
    globalThis.SN_FEEDBACK.getPublic = async () => ({ ...fix });
    globalThis.SN_MANAGE_REVIEW.canReopen = () => true;
  }, FIX);
}
const server = (app) => app.evaluate(() => JSON.parse(JSON.stringify(globalThis.__server)));
const riapri = (app) => app.evaluate(() => { globalThis.__server.acceso = false; });

test('r2 «Ancora rotto?» scritto in manutenzione parte da solo quando finisce', async ({ app, openTab }) => {
  await serverFinto(app);
  const page = await openTab('filo://board/board.html');
  await page.waitForFunction(() => window.__boardTest && window.SN_MANAGE_REVIEW);
  await page.evaluate((fix) => {
    window.__boardTest.setReleasedVersion('0.2.71');
    window.__boardTest.setData([fix]);
  }, FIX);
  const card = page.locator('.bd-card').first();
  await card.locator('.bd-reopen-link').click();
  await card.locator('.bd-reopen-text').fill('Premo Condividi e non si apre niente');
  await card.locator('.bd-reopen-actions button', { hasText: 'Invia' }).click();
  // La risposta è arrivata: conferma, attesa o errore.
  await expect(card.locator('.bd-reopen-actions button', { hasText: 'Invia' }).and(page.locator(':disabled'))).toHaveCount(0, { timeout: 20_000 });
  await page.screenshot({ path: 'tests/.shots/giro1-r2-ancora-rotto.png' });
  expect((await server(app)).feedback).toEqual([]);
  await riapri(app);
  await expect.poll(async () => (await server(app)).feedback.length, { timeout: 45_000 }).toBe(1);
});

test('r2 «Applica il consiglio» dato in manutenzione parte da solo quando finisce', async ({ app, openTab }) => {
  const due = domanda(54);
  due.opzioni = [...due.opzioni, { testo: 'Archivia', pro: 'Costa niente.', contro: 'Si ferma.', azione: { tipo: 'archivia', feedbackId: 'fb-813' } }];
  await mainFinto(app, { feedbacks: PRATICHE, domande: [due], riferimenti: RIFERIMENTI });
  await serverFinto(app);
  await app.evaluate(({ ipcMain }) => {
    const finto = ipcMain._invokeHandlers.get('filo:message');
    ipcMain.removeHandler('filo:message');
    ipcMain.handle('filo:message', (ev, m) => (/^domanda_rispondi$|^domande_in_attesa$|^domande_consiglio$/.test(m && m.type) ? globalThis.__mgFintoOrig : finto)(ev, m));
  });
  const page = await openTab(MANAGE);
  await aspettaAvvio(page);
  await page.locator('.mg-sezione[data-sezione="domande"]').click();
  await page.locator('#mgDomandeLista .mg-domanda[data-id="D-54"]').click();
  const dq = page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-54"]');
  await dq.locator('.mg-dq-applica').click();
  await expect(dq.locator('.mg-dq-msg')).toContainText('manutenzione', { timeout: 20_000 });
  await page.screenshot({ path: 'tests/.shots/giro1-r2-consiglio.png' });
  await riapri(app);
  await expect.poll(async () => (await server(app)).risposte.length, { timeout: 45_000 }).toBe(1);
});
