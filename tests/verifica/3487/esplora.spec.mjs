// Esplorazione della verifica, da non tenere.
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';

const CLIENT_ID = 'test-client-3487b';
async function risposta(page) {
  await page.waitForFunction(() => window.__filoDashActions && window.__filoDashActions.ricompenseAvvio, null, { timeout: 0 });
  await page.evaluate(() => window.__filoDashActions.ricompenseAvvio());
}
async function laHome(app) {
  const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://newtab'), 'niente home');
  await risposta(page);
  return page;
}
async function semina(app, schede, novita = {}) {
  await app.evaluate(async ({ app }, { clientId, schede, novita }) => {
    await globalThis.chrome.storage.local.set({ sn_feedback_client_id: clientId });
    const H = globalThis.SN_FEEDBACK_CLIENT_ID_HASH;
    const mio = await H.hashClientId(clientId);
    const carte = [];
    for (const c of schede) carte.push({ statusPublic: 'closed', status: 'done', subSeq: 0, createdAt: '2026-11-22T10:00:00.000Z', ...c, clientIdTag: await H.cardTag(c._id, mio) });
    globalThis.SN_FEEDBACK.getManyPublic = async (ids) => carte.filter((c) => (ids || []).map(String).includes(String(c._id)));
    await globalThis.SN_FEEDBACK_MINE.scrivi({ ids: schede.map((c) => c._id), checkedAt: 0 });
    const PN = globalThis.SN_PATCH_NOTES;
    PN.NOTES.length = 0;
    PN.NOTES.push({ version: app.getVersion(), date: '2026-12-22', features: [], fixes: [], ...novita });
    const K = globalThis.SN_CONST.STORAGE_KEYS;
    await globalThis.SN_STORAGE.setRaw(K.LAST_SEEN_NOTES, null);
    await globalThis.SN_STORAGE.setRaw(K.LAST_SEEN_VERSION, app.getVersion());
    globalThis.__partite = [];
    globalThis.SN_FEEDBACK.encryptionUnavailable = () => '';
    globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__partite.push(p); return { id: `f${globalThis.__partite.length}`, seq: 900 }; };
  }, { clientId: CLIENT_ID, schede, novita });
}

const LUNGA = 'Grazie per averlo scritto.\nAdesso la home può avere una tua foto come sfondo: incollala in chat e chiedilo a Filo.\n<img src=x onerror="window.__xss=1"> La foto non si taglia da sola: la scegli tu, perché ognuna ha il suo punto importante.\nSe non ti piace, un clic la toglie. ' + 'parolalunghissimasenzaspazi'.repeat(9);

test('tante risolte, testi lunghi, markup', async ({ app }) => {
  const page = await laHome(app);
  await semina(app, Array.from({ length: 7 }, (_, i) => ({ _id: `fb${i}`, seq: 100 + i, name: i ? `Segnalazione ${i} ${'con un titolo lungo '.repeat(i)}` : '<b>titolo</b>', userNote: LUNGA.slice(0, 500) })), {
    features: [{ testo: 'x', segnalazione: [101, 102], apri: 'filo://options/options.html' }],
  });
  await page.reload(); await risposta(page);
  const r = page.locator('#thanksOverlay');
  await expect(r).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'tests/.shots/v2-tante.png' });
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  const m = await r.locator('.dash-recap-box').evaluate((b) => { const q = b.getBoundingClientRect(); const body = b.querySelector('.dash-recap-body'); return { h: q.height, w: q.width, top: q.top, sw: body.scrollWidth, cw: body.clientWidth, sh: body.scrollHeight, ch: body.clientHeight, vh: innerHeight }; });
  console.log('MISURE', JSON.stringify(m));
  // non mi convince: incollato di 3000 caratteri
  await r.getByRole('button', { name: 'Non mi convince' }).first().click();
  const campo = r.locator('textarea').first();
  await campo.fill('');
  await campo.evaluate((c) => { c.focus(); document.execCommand('insertText', false, 'a'.repeat(3000)); });
  console.log('INCOLLATI 3000, RESTANO', await campo.evaluate((c) => c.value.length));
  await page.screenshot({ path: 'tests/.shots/v2-scrivi.png' });
  // due campi aperti insieme
  await r.getByRole('button', { name: 'Non mi convince' }).first().click();
  console.log('CAMPI', await r.locator('textarea').count(), 'PIENI', await r.locator('.dash-recap-done:visible').allTextContents());
  // doppio clic su Invia
  await r.locator('textarea').nth(1).fill('seconda');
  await r.locator('.dash-thanks-invia').nth(1).dblclick();
  await page.waitForTimeout(1500);
  console.log('PARTITE', JSON.stringify(await app.evaluate(() => globalThis.__partite.map((p) => [p.text.slice(0, 40), p.parentId]))));
  await page.screenshot({ path: 'tests/.shots/v2-inviata.png' });
  // la X col testo scritto a metà
  await r.locator('.dash-recap-x').click();
  await expect(r).toHaveCount(0);
  await page.reload(); await risposta(page);
  console.log('DOPO LA X, TORNA?', await page.locator('#thanksOverlay').count());
});

test('senza titolo, senza numero, senza frase', async ({ app }) => {
  const page = await laHome(app);
  await semina(app, [{ _id: 'fbN', name: '', userNote: '' }]);
  await page.reload(); await risposta(page);
  await expect(page.locator('#thanksOverlay')).toBeVisible();
  await page.waitForTimeout(500);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: 'tests/.shots/v2-vuota.png' });
  await page.locator('#thanksOverlay').getByRole('button', { name: 'Non mi convince' }).click();
  await page.screenshot({ path: 'tests/.shots/v2-vuota-scrivi.png' });
});
