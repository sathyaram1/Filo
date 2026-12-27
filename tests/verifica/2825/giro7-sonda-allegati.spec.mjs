// #2825 giro 7: l'allegato di una risposta in attesa, ritirata o rifiutata, torna nella casella come allegato.
import { test, expect } from '../../fixtures/electron.mjs';
import { MANAGE, PRATICHE, RIFERIMENTI, domanda, mainFinto, aspettaAvvio } from '../../helpers/gestioneMainFinto.mjs';

test('la risposta in attesa ritirata, o rifiutata dal server, ridà testo e allegato', async ({ app, openTab }) => {
  await mainFinto(app, { feedbacks: PRATICHE, domande: [domanda(52)], riferimenti: RIFERIMENTI });
  await app.evaluate(({ ipcMain }) => {
    globalThis.__s = { acceso: true, risposte: [] };
    const vera = globalThis.fetch;
    const j = (status, corpo) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
    globalThis.fetch = async (input, init = {}) => {
      const u = String((input && input.url) || input);
      if (/\/ownerDomande$/.test(u)) {
        if (globalThis.__s.acceso) return j(503, { error: { status: 'UNAVAILABLE', message: globalThis.SN_MANUTENZIONE.FRASE, details: { reason: 'manutenzione' } } });
        globalThis.__s.risposte.push(JSON.parse(init.body).data);
        return j(400, { error: { status: 'FAILED_PRECONDITION', message: 'La domanda è già chiusa.' } });
      }
      if (u.includes('firestore.googleapis.com')) return j(404, { error: { status: 'NOT_FOUND', message: 'Document not found.' } });
      return vera(input, init);
    };
    const M = process.getBuiltinModule('module');
    const ga = M._cache[Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x))].exports;
    ga.isAdmin = () => true; ga.isSignedIn = () => true; ga.getIdToken = async () => 'tok';
    const finto = ipcMain._invokeHandlers.get('filo:message');
    ipcMain.removeHandler('filo:message');
    ipcMain.handle('filo:message', (ev, m) => (/^domanda_rispondi$|^domande_in_attesa$/.test(m && m.type) ? globalThis.__mgFintoOrig : finto)(ev, m));
  });
  const page = await openTab(MANAGE);
  await aspettaAvvio(page);
  await page.evaluate(() => { window.SN_FEEDBACK.uploadAttachment = async (f, name) => ({ kind: 'file', url: 'https://firebasestorage.googleapis.com/v0/b/x/o/1', name, type: f.type }); });
  await page.locator('.mg-sezione[data-sezione="domande"]').click();
  await page.locator('#mgDomandeLista .mg-domanda[data-id="D-52"]').click();
  const q = page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-52"]');
  const manda = async () => {
    await q.locator('.mg-dq-tasti button', { hasText: 'Rispondi' }).click();
    await expect(q.locator('.mg-dq-turno--attesa')).toBeVisible();
    await expect(q.locator('.mg-dq-allegato-x')).toHaveCount(0);
  };
  await q.locator('.mg-dq-testo').fill('Vedi il file');
  await q.locator('.mg-dq-testo').evaluate((el) => {
    const dt = new DataTransfer();
    dt.items.add(new File(['# note'], 'note.md', { type: 'text/markdown' }));
    el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await expect(q.locator('.mg-dq-allegato')).toHaveText([/note\.md/]);
  await manda();
  await page.screenshot({ path: 'tests/.shots/giro7-attesa-allegato.png' });
  await q.locator('.mg-dq-turno--attesa button', { hasText: 'Ritira' }).click();
  await expect(q.locator('.mg-dq-testo')).toHaveValue('Vedi il file');
  await expect(q.locator('.mg-dq-allegato')).toHaveText([/note\.md/]);
  await manda();
  await app.evaluate(() => { globalThis.__s.acceso = false; });
  await expect(q.locator('.mg-dq-msg')).toHaveText('Non riuscito: La domanda è già chiusa.', { timeout: 40_000 });
  await expect(q.locator('.mg-dq-testo')).toHaveValue('Vedi il file');
  await expect(q.locator('.mg-dq-allegato')).toHaveText([/note\.md/]);
});
