// Esplorazione del giro 5 di #1692: il filo unico fra le schede dopo una chiusura e con due turni insieme.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const chatDi = (app, testo) => app.evaluate(async (_e, t) => (await globalThis.SN_IL_FILO.chats())
  .filter((c) => !c.app && c.messages.some((m) => m.text === t)).map((c) => c.id), testo);

async function davanti(shell, page, i) {
  await shell.evaluate(async (k) => {
    const s = await window.filoShell.tabs.snapshot();
    const t = s.tabs.filter((x) => String(x.url).startsWith('filo://newtab'))[k];
    await window.filoShell.tabs.activate(t.id);
  }, i);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

test('chiusa in A con /clear: B scrive una nuova, A la raggiunge', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const a = await home(app);
  const b = await openTab('filo://newtab/');
  await expect(b.locator('#input')).toBeVisible();
  await modelloFinto(app, [{ text: 'Le orche cacciano in gruppo.' }, { text: 'Le balene filtrano il krill.' }, { text: 'Anche i delfini.' }]);
  await davanti(shell, a, 0);
  await chiedi(a, 'come cacciano le orche?');
  await expect(a.locator('.dash-bubble-filo', { hasText: 'Le orche cacciano' })).toBeVisible({ timeout: 10_000 });
  await expect(a.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  const [orche] = await chatDi(app, 'come cacciano le orche?');
  await a.locator('#input').fill('/clear');
  await a.locator('#input').press('Enter');
  await davanti(shell, b, 1);
  await chiedi(b, 'e le balene?');
  await expect(b.locator('.dash-bubble-filo', { hasText: 'Le balene filtrano' })).toBeVisible({ timeout: 10_000 });
  await expect(b.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  const balene = await chatDi(app, 'e le balene?');
  console.log('orche', orche, 'balene', balene);
  await davanti(shell, a, 0);
  await chiedi(a, 'e i delfini?');
  await expect(a.locator('.dash-bubble-filo', { hasText: 'Anche i delfini' })).toBeVisible({ timeout: 10_000 });
  const delfini = await chatDi(app, 'e i delfini?');
  console.log('delfini', delfini);
  expect(balene[0]).not.toBe(orche);
  expect(delfini).toEqual(balene);
  // Ognuna vede anche lo scambio fatto nell'altra.
  await expect(a.locator('#bubbles', { hasText: 'Le balene filtrano' })).toHaveCount(1, { timeout: 10_000 });
  await davanti(shell, b, 1);
  await expect(b.locator('#bubbles .dash-bubble-filo', { hasText: 'Anche i delfini' })).toBeVisible({ timeout: 10_000 });
  await expect(b.locator('#bubbles .dash-bubble-user', { hasText: 'e i delfini?' })).toBeVisible({ timeout: 10_000 });
  await ripristina(app);
});

test('due schede, filo condiviso: dopo l\'adozione ognuna vede le risposte date nell\'altra', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const a = await home(app);
  const b = await openTab('filo://newtab/');
  await expect(b.locator('#input')).toBeVisible();
  await modelloFinto(app, [{ text: 'Le orche cacciano in gruppo.' }, { text: 'Le balene filtrano il krill.' }, { text: 'Anche i delfini.' }, { text: 'Gli squali no.' }]);
  await davanti(shell, a, 0);
  await chiedi(a, 'come cacciano le orche?');
  await expect(a.locator('.dash-bubble-filo', { hasText: 'Le orche cacciano' })).toBeVisible({ timeout: 10_000 });
  await expect(a.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await davanti(shell, b, 1);
  await chiedi(b, 'e le balene?');
  await expect(b.locator('.dash-bubble-filo', { hasText: 'Le balene filtrano' })).toBeVisible({ timeout: 10_000 });
  await expect(b.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await davanti(shell, a, 0);
  await expect(a.locator('#bubbles .dash-bubble-filo', { hasText: 'Le balene filtrano' })).toBeVisible({ timeout: 10_000 });
  await chiedi(a, 'e i delfini?');
  await expect(a.locator('.dash-bubble-filo', { hasText: 'Anche i delfini' })).toBeVisible({ timeout: 10_000 });
  await expect(a.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await davanti(shell, b, 1);
  await expect(b.locator('#bubbles .dash-bubble-user', { hasText: 'e i delfini?' })).toBeVisible({ timeout: 10_000 });
  await expect(b.locator('#bubbles .dash-bubble-filo', { hasText: 'Anche i delfini' })).toBeVisible({ timeout: 10_000 });
  await chiedi(b, 'e gli squali?');
  await expect(b.locator('.dash-bubble-filo', { hasText: 'Gli squali no' })).toBeVisible({ timeout: 10_000 });
  await davanti(shell, a, 0);
  await expect(a.locator('#bubbles .dash-bubble-filo', { hasText: 'Gli squali no' })).toBeVisible({ timeout: 10_000 });
  const testi = (p) => p.locator('#bubbles .dash-bubble-user, #bubbles .dash-bubble-filo').allInnerTexts();
  console.log('A', JSON.stringify(await testi(a)));
  console.log('B', JSON.stringify(await testi(b)));
  await a.screenshot({ path: 'tests/.shots/1692-g5-adozione-a.png' });
  await ripristina(app);
});

test('due turni insieme da due schede', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const a = await home(app);
  const b = await openTab('filo://newtab/');
  await expect(b.locator('#input')).toBeVisible();
  await modelloFinto(app, [{ text: 'Le orche cacciano in gruppo.' }, { text: 'Primo seguito.' }, { text: 'Le balene filtrano il krill.', ritardoMs: 4000 }, { text: 'Anche i delfini.' }]);
  await davanti(shell, a, 0);
  await chiedi(a, 'come cacciano le orche?');
  await expect(a.locator('.dash-bubble-filo', { hasText: 'Le orche cacciano' })).toBeVisible({ timeout: 10_000 });
  await expect(a.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await chiedi(a, 'e poi?');
  await expect(a.locator('.dash-bubble-filo', { hasText: 'Primo seguito' })).toBeVisible({ timeout: 10_000 });
  await expect(a.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  // A chiede, il modello ci mette 4 s; intanto B scrive.
  await chiedi(a, 'e le balene?');
  await davanti(shell, b, 1);
  const t0 = Date.now();
  await chiedi(b, 'e i delfini?');
  await expect(b.locator('.dash-bubble-filo', { hasText: 'Anche i delfini' })).toBeVisible({ timeout: 15_000 });
  console.log('risposta in B dopo', Date.now() - t0, 'ms');
  await expect(a.locator('.dash-bubble-filo', { hasText: 'Le balene filtrano' })).toBeVisible({ timeout: 15_000 });
  const chats = await app.evaluate(async () => (await globalThis.SN_IL_FILO.chats()).filter((c) => !c.app && c.messages.length)
    .map((c) => ({ id: c.id, finita: !!c.finita, m: c.messages.map((m) => `${m.role}:${m.text}`) })));
  console.log(JSON.stringify(chats, null, 1));
  const calls = await chiamateAlModello(app);
  console.log('ultima chiamata, coda:', JSON.stringify(calls[calls.length - 1].slice(-3)).slice(0, 1500));
  await expect(b.locator('#bubbles .dash-bubble-filo', { hasText: 'Le balene filtrano' })).toBeVisible({ timeout: 10_000 });
  await b.screenshot({ path: 'tests/.shots/1692-g5-concorrenti-b.png' });
  await a.screenshot({ path: 'tests/.shots/1692-g5-concorrenti-a.png' });
  await ripristina(app);
});
