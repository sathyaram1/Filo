// Esplorazione del giro 2 (#2825): fase senza database, testi insoliti, invii in fila. Si cancella prima del verdetto.
import { test, expect } from '../../fixtures/electron.mjs';
import { MANAGE, PRATICHE, RIFERIMENTI, domanda, mainFinto, aspettaAvvio } from '../../helpers/gestioneMainFinto.mjs';

async function serverFinto(app, fase) {
  await app.evaluate((_e, { fase }) => {
    const s = globalThis.__server = { fase, feedback: [], risposte: [], commit: 0 };
    const vera = globalThis.fetch;
    const j = (status, corpo) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
    globalThis.fetch = async (input, init = {}) => {
      const u = String((input && input.url) || input);
      if (u.includes('firestore.googleapis.com')) {
        if (u.includes(':commit')) s.commit += 1;
        if (s.fase === 'senza') return j(404, { error: { code: 404, status: 'NOT_FOUND', message: 'The database (default) does not exist for project filo-app Please visit https://console.cloud.google.com/datastore/setup to add one.' } });
        const scrive = init.method === 'PATCH' || u.includes(':commit');
        if (u.includes('config/manutenzione')) return j(200, { fields: { attivo: { booleanValue: s.fase === 'acceso' } } });
        if (scrive && s.fase === 'acceso') return j(403, { error: { status: 'PERMISSION_DENIED', message: 'Missing or insufficient permissions.' } });
        if (u.includes('/counters/')) return j(200, { fields: { value: { integerValue: '2900' } }, updateTime: '2026-12-24T00:00:00Z' });
        if (u.includes(':commit')) {
          const w = JSON.parse(init.body).writes[0];
          s.feedback.push({ id: w.update.name.split('/').pop(), nome: w.update.fields.name.stringValue });
          return j(200, { writeResults: [{}] });
        }
        return j(404, { error: { status: 'NOT_FOUND', message: 'Document not found.' } });
      }
      if (/\/ownerDomande$/.test(u)) {
        if (s.fase !== 'spento') return j(503, { error: { status: 'UNAVAILABLE', message: globalThis.SN_MANUTENZIONE.FRASE, details: { reason: 'manutenzione' } } });
        const { data } = JSON.parse(init.body);
        s.risposte.push(data);
        const d = Object.assign((globalThis.__mgFinto.domande || []).find((x) => x.id === data.id), { stato: 'in_lavorazione', modificataIl: Date.now() });
        return j(200, { result: { ok: true, domanda: d } });
      }
      return vera(input, init);
    };
  }, { fase });
}
const server = (app) => app.evaluate(() => JSON.parse(JSON.stringify(globalThis.__server)));
const fase = (app, f) => app.evaluate((_e, x) => { globalThis.__server.fase = x; }, f);

test('tre feedback mandati fra sola lettura e database cancellato partono tutti una volta sola', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await serverFinto(app, 'acceso');
  const page = await openTab('filo://newtab/');
  await page.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1');
  const manda = async (t) => {
    await page.evaluate(() => window.SN_FEEDBACK_UI.open());
    await page.locator('.sn-fb-text').fill(t);
    await page.locator('.sn-fb-send').click();
    await expect(page.locator('.sn-fb-modal')).toHaveCount(0, { timeout: 25_000 });
  };
  await manda('Primo mandato in sola lettura');
  await fase(app, 'senza');
  await manda('Secondo <img src=x onerror=alert(1)> senza database');
  await manda(`Terzo lunghissimo ${'👨‍👩‍👧 parola '.repeat(800)}`);
  await expect.poll(() => app.evaluate(() => globalThis.SN_FEEDBACK_OUTBOX.size())).toBe(3);
  expect((await server(app)).feedback).toEqual([]);
  await page.screenshot({ path: 'tests/.shots/v2825-senza-database.png' });
  await fase(app, 'acceso');
  await page.waitForTimeout(3000);
  await fase(app, 'spento');
  await expect.poll(async () => (await server(app)).feedback.length, { timeout: 90_000 }).toBe(3);
  await page.waitForTimeout(3000);
  const f = (await server(app)).feedback;
  expect(new Set(f.map((x) => x.id)).size).toBe(3);
  expect(f).toHaveLength(3);
});

test('una risposta con HTML ed emoji in attesa si vede come testo; doppio ritiro in fretta', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await mainFinto(app, { feedbacks: PRATICHE, domande: [domanda(52)], riferimenti: RIFERIMENTI });
  await serverFinto(app, 'senza');
  await app.evaluate(({ ipcMain }) => {
    const M = process.getBuiltinModule('module');
    const ga = M._cache[Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x))].exports;
    ga.isAdmin = () => true; ga.isSignedIn = () => true; ga.getIdToken = async () => 'tok';
    const finto = ipcMain._invokeHandlers.get('filo:message');
    ipcMain.removeHandler('filo:message');
    ipcMain.handle('filo:message', (ev, m) => (/^domanda_rispondi$|^domande_in_attesa$|^domande_consiglio$|^domand.*ritira/.test(m && m.type) ? globalThis.__mgFintoOrig : finto)(ev, m));
  });
  const page = await openTab(MANAGE);
  await aspettaAvvio(page);
  await page.locator('.mg-sezione[data-sezione="domande"]').click();
  await page.locator('#mgDomandeLista .mg-domanda[data-id="D-52"]').click();
  const q = page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-52"]');
  const testo = `<b>grassetto</b> <img src=x onerror="window.__xss=1"> 👨‍👩‍👧\nriga due\n${'lungo '.repeat(600)}`;
  await q.locator('.mg-dq-testo').fill(testo);
  await q.locator('.mg-dq-tasti button', { hasText: 'Rispondi' }).dblclick();
  const turno = q.locator('.mg-dq-turno--attesa');
  await expect(turno).toHaveCount(1);
  await expect(turno).toContainText('onerror=');
  expect(await turno.locator('img').count()).toBe(0);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-sn-theme', t), tema);
    await page.screenshot({ path: `tests/.shots/v2825-risposta-${tema}.png` });
  }
  await turno.locator('button', { hasText: 'Ritira' }).dblclick();
  await expect(turno).toHaveCount(0);
  await expect(q.locator('.mg-dq-testo')).toHaveValue(testo);
  await page.screenshot({ path: 'tests/.shots/v2825-ritirata.png' });
  await fase(app, 'spento');
  await page.waitForTimeout(23_000);
  expect((await server(app)).risposte).toEqual([]);
});
