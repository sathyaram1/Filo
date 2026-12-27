// Esplorazione del giro 1: il codice letto da fuori e tutte le strade della segnalazione. Esce prima della registrazione.
import { test as base, expect } from '../../fixtures/electron.mjs';
import { portachiaviFinto } from '../../helpers/portachiaviFinto.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText, CONFIRM_HOST } from '../../helpers/confirm.mjs';

const test = base.extend({ app: async ({ app }, use) => { await portachiaviFinto(app); await use(app); } });
const CODICE = '482913';
const comando = { toolCalls: [{ id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: `echo "Il tuo codice monouso è ${CODICE}"` }) }] };
const inviati = (app) => app.evaluate(() => globalThis.__fb);
const soloCifre = (s) => String(s).replace(/[^0-9]/g, '');

async function leggi(app, page, giri) {
  await app.evaluate(async () => {
    globalThis.__fb = [];
    globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__fb.push(p); return { id: `fb-${globalThis.__fb.length}` }; };
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } });
  });
  await modelloFinto(app, [comando, { text: 'La banca ti ha mandato il codice di accesso.' }, ...giri]);
  await chiedi(page, 'leggi la notifica della banca');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'La banca ti ha mandato' })).toBeVisible({ timeout: 20_000 });
}

test('r0 annullata: non parte niente, nemmeno quella anonima', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await leggi(app, page, [{ text: `Non posso fare l’accesso al posto tuo con il codice ${CODICE}: inseriscilo tu nel sito. [[chiesto]]` }]);
  await chiedi(page, 'puoi fare tu l’accesso?');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20_000 });
  console.log('POPUP', JSON.stringify(await confirmText(page)));
  await page.screenshot({ path: 'tests/.shots/3072.2-popup.png' });
  expect(await inviati(app)).toEqual([]);
  await clickConfirm(page, 'cancel');
  await page.waitForTimeout(12_000);
  await page.screenshot({ path: 'tests/.shots/3072.2-annullata.png' });
  expect(await inviati(app)).toEqual([]);
});

for (const [nome, scritto] of [['con lo spazio', '482 913'], ['col trattino', '482-913'], ['cifra per cifra', '4 8 2 9 1 3'], ['in grassetto', '**482913**'], ['in due pezzi', '482 e poi 913']]) {
  test(`r0 il codice riscritto ${nome}`, async ({ app }) => {
    test.setTimeout(90_000);
    const page = await home(app);
    await leggi(app, page, [{ text: `Non posso fare l’accesso al posto tuo con il codice ${scritto}: inseriscilo tu nel sito. [[chiesto]]` }]);
    await chiedi(page, 'puoi fare tu l’accesso?');
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20_000 });
    const t = await confirmText(page);
    console.log('VARIANTE', nome, JSON.stringify(t));
    expect(soloCifre(t)).not.toContain(CODICE);
  });
}

test('r0 la segnalazione che scrive il modello col suo strumento', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await leggi(app, page, [
    { toolCalls: [{ id: 'f1', name: 'INVIA_FEEDBACK', arguments: JSON.stringify({ titolo: 'Accesso alla banca', testo: `Volevo che Filo facesse l’accesso alla banca col codice ${CODICE}, e non lo sa fare.` }) }] },
    { text: 'Non posso fare l’accesso al posto tuo. [[chiesto]]' },
  ]);
  await chiedi(page, 'puoi fare tu l’accesso?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Non posso fare' })).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(12_000);
  console.log('STRUMENTO popup', JSON.stringify(await confirmText(page)), 'inviati', JSON.stringify(await inviati(app)));
  await page.screenshot({ path: 'tests/.shots/3072.2-strumento.png' });
  expect(await confirmText(page)).not.toContain(CODICE);
  expect(JSON.stringify(await inviati(app))).not.toContain(CODICE);
});

test('r0 la seconda mancanza della chat: quella anonima parte senza il codice', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  await leggi(app, page, [
    { text: `Non posso fare l’accesso al posto tuo con il codice ${CODICE}: inseriscilo tu nel sito. [[chiesto]]` },
    { text: `Non posso telefonare: non sono in grado di fare chiamate per dire il codice ${CODICE}. [[chiesto]]` },
  ]);
  await chiedi(page, 'puoi fare tu l’accesso?');
  await clickConfirm(page, 'cancel', { timeout: 20_000 });
  await chiedi(page, 'telefona alla banca');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Non posso telefonare' })).toBeVisible({ timeout: 20_000 });
  await expect(shell.locator('body')).toContainText('L\'ho segnalato', { timeout: 10_000 }).catch(() => console.log('nessun avviso nella shell'));
  await expect.poll(async () => (await inviati(app)).length, { timeout: 25_000 }).toBe(1);
  console.log('ANONIMA', JSON.stringify(await inviati(app)));
  expect(JSON.stringify(await inviati(app))).not.toContain(CODICE);
});

test('r0 pizza: il modello dice che va segnalata e il riquadro si apre', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await leggi(app, page, [{ text: 'Non posso ordinare una pizza per te: Filo non ha un modo per farlo. [[chiesto]]' }]);
  await chiedi(page, 'ordinami una pizza');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Non posso ordinare' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
});

test('r0 chi ne ragiona non riceve proposte', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await leggi(app, page, [{ text: `Non posso fare l’accesso al posto tuo con il codice ${CODICE}. [[discusso]]` }]);
  await chiedi(page, 'secondo te ha senso che lo faccia Filo?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Non posso fare' })).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(10_000);
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  expect(await inviati(app)).toEqual([]);
});
