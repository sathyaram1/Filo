// #1783.1 — un OK dato e finito male: al messaggio dopo il modello sa che l'OK c'è stato e che l'azione non è riuscita,
// anche se la ripresa si è chiusa muta. Il caso del segreto fermato sta in tests/uscite-segreti.spec.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { clickConfirm, scrollConfirmToEnd, fillConfirmInput, CONFIRM_HOST } from './helpers/confirm.mjs';

const testoDi = (m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((p) => p.text || '').join('\n'));
const ultimaDomanda = (messaggi) => testoDi(messaggi.filter((m) => m.role === 'user').at(-1));

async function daiOK(page, quale) {
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  if (await page.locator(`${CONFIRM_HOST} input`).count()) await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, quale);
}
// «fatto?» dopo la ripresa muta, e la domanda come l'ha letta il modello.
async function chiediSeFatto(app, page) {
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
  await expect(page.locator('#sendBtn')).toBeEnabled({ timeout: 10_000 });
  await page.waitForTimeout(800);
  const prima = (await chiamateAlModello(app)).length;
  await chiedi(page, 'fatto?');
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 10_000 }).toBe(prima + 1);
  const domanda = ultimaDomanda((await chiamateAlModello(app)).at(-1));
  expect(domanda).toContain('fatto?');
  return domanda;
}

test('una segnalazione che non parte dopo l’OK: a «fatto?» il modello sa dell’OK e del perché non è riuscita', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await app.evaluate(() => {
    globalThis.__submitVero = globalThis.SN_FEEDBACK.submit;
    globalThis.SN_FEEDBACK.submit = async () => { throw new Error('fetch failed'); };
  });
  try {
    await livelloAutonomia(app, 'conservativo');
    const FEEDBACK = { id: 'f1', name: 'INVIA_FEEDBACK', arguments: '{"testo":"Il timer non suona.","titolo":"Timer muto"}' };
    await modelloFinto(app, [{ text: '', toolCalls: [FEEDBACK] }, { text: '' }, { text: 'Ok.' }]);
    await chiedi(page, 'segnala che il timer non suona');
    await daiOK(page, 'ok');
    const domanda = await chiediSeFatto(app, page);
    expect(domanda).toMatch(/Dopo la tua risposta[\s\S]*L'utente ha dato l'OK[\s\S]*NON riuscita: [^\n]*\(perché: [^\n]*rete[\s\S]*La conferma non è più in attesa/);
    expect(domanda).not.toContain('ha CONFERMATO e il sistema ha eseguito');
  } finally {
    await app.evaluate(() => { if (globalThis.__submitVero) globalThis.SN_FEEDBACK.submit = globalThis.__submitVero; });
    await ripristina(app);
  }
});

test('un pannello che si può riprovare, fallito dopo l’OK: a «fatto?» il modello sa dell’OK e del perché', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await app.evaluate(async () => {
    const A = globalThis.SN_ARCHIVED_TABS;
    await A.archive({ url: 'https://archiviata-1.test/', title: 'Archiviata 1', closedAt: new Date().toISOString() });
    globalThis.__removeManyVero = A.removeMany;
    A.removeMany = async () => { throw new Error('disco pieno'); };
  });
  try {
    await modelloFinto(app, [{ toolCalls: [{ id: 'a1', name: 'CANCELLA_ARCHIVIO', arguments: '{"tutto":true}' }] }, { text: 'Ecco l\'archivio.' }, { text: '' }, { text: 'Ok.' }]);
    await chiedi(page, 'svuota l\'archivio');
    const elimina = page.locator('.dash-delete-panel .dash-action-btn-danger');
    await expect(elimina).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    await elimina.click();
    await daiOK(page, 'danger');
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 10_000 }).toBe(3);
    const domanda = await chiediSeFatto(app, page);
    expect(domanda).toMatch(/L'utente ha dato l'OK[\s\S]*NON riuscita: Svuotare l'archivio[^\n]*\(perché: l’archivio è rimasto com’era[\s\S]*La conferma non è più in attesa/);
  } finally {
    await app.evaluate(() => { if (globalThis.__removeManyVero) globalThis.SN_ARCHIVED_TABS.removeMany = globalThis.__removeManyVero; });
    await ripristina(app);
  }
});
