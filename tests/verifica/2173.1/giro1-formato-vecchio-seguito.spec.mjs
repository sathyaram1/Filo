// Verifica #2173.1, giro 1: col modello che scrive le azioni nel testo, il seguito letto dal turno riceve la sua
// risposta dopo un comando secco, resta nella conversazione nell'ordine giusto e non si ripete al turno dopo.
import { test, expect } from '../../fixtures/electron.mjs';
import { configureModel, copione, ripristina } from '../../helpers/copione.mjs';

const TIMER = (text = '') => JSON.stringify({ text, actions: [{ type: 'TIMER', secondi: 120, etichetta: 'Pasta' }] });

// I cambi chiesti alla rete prima del modello, rallentati: il seguito entra già nella prima chiamata.
async function cambiLenti(app) {
  await app.evaluate(() => {
    globalThis.__fetchPrimaDeiCambi = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      if (/frankfurter/.test(String(url))) {
        await new Promise((ok) => setTimeout(ok, 1_500));
        return new Response(JSON.stringify({ base: 'EUR', date: '2026-11-04', rates: { USD: 1.08 } }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return globalThis.__fetchPrimaDeiCambi(url, init);
    };
  });
}
const rete = (app) => app.evaluate(() => { if (globalThis.__fetchPrimaDeiCambi) globalThis.fetch = globalThis.__fetchPrimaDeiCambi; });

const messaggiDellaChat = (app, testo) => app.evaluate(async (_e, t) => {
  for (const c of await globalThis.SN_FILO_CHATS.list()) {
    const chat = await globalThis.SN_FILO_CHATS.get(c.id);
    if (chat && chat.messages.some((m) => m.text === t)) return chat.messages.map((m) => `${m.role}: ${m.text}`);
  }
  return [];
}, testo);

const timerPasta = (page) => page.evaluate(() => new Promise((ok) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.FILO_GET_TIMERS }, ok)))
  .then((r) => JSON.stringify(r).split('Pasta').length - 1);

async function chiedi(page, testo) {
  await page.locator('#input').fill(testo);
  await page.locator('#input').press('Enter');
}

test('il seguito letto prima della prima chiamata resta in ordine nella conversazione, e il turno dopo non lo ripete', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  try {
    await cambiLenti(app);
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    await configureModel(app);
    await copione(app, [{ testo: TIMER() }, { testo: 'Timer messo, e sono le cinque.' }, { testo: 'Va bene.' }]);
    const page = await openTab('filo://newtab/');
    await chiedi(page, 'metti un timer di due minuti');
    await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 5_000 });
    await chiedi(page, 'e poi dimmi che ore sono');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'sono le cinque' })).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#stopBtn')).toBeHidden({ timeout: 10_000 });
    await expect(page.locator('.dash-bubble-user.dash-bubble-attesa')).toHaveCount(0);
    expect(await timerPasta(page)).toBe(1);
    await expect.poll(() => messaggiDellaChat(app, 'metti un timer di due minuti'), { timeout: 10_000 }).toEqual([
      'user: metti un timer di due minuti', 'user: e poi dimmi che ore sono', 'filo: Timer messo, e sono le cinque.',
    ]);
    await page.screenshot({ path: 'tests/.shots/verifica-2173.1-ordine.png' });

    await chiedi(page, 'grazie');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Va bene.' })).toBeVisible({ timeout: 15_000 });
    const terza = await app.evaluate(() => JSON.stringify(globalThis.__messaggi[2] || null));
    expect(terza.split('e poi dimmi che ore sono').length - 1).toBe(1);
    expect(terza.split('sono le cinque').length - 1).toBe(1);
    expect(await timerPasta(page)).toBe(1);
  } finally {
    await rete(app);
    await ripristina(app);
  }
});

test('due seguiti, uno letto prima della prima chiamata e uno scritto durante, hanno risposta nello stesso turno', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  try {
    await cambiLenti(app);
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    await configureModel(app);
    await copione(app, [
      { pensa: ['Metto il timer. ', 'Ecco. '], ogni: 1_500, testo: TIMER() },
      { testo: 'Timer messo, sono le cinque e domani piove.' },
    ]);
    const page = await openTab('filo://newtab/');
    await chiedi(page, 'metti un timer di due minuti');
    await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 5_000 });
    await chiedi(page, 'e poi dimmi che ore sono');
    await expect(page.locator('.dash-activity-trama').first()).toContainText('Metto il timer', { timeout: 8_000 });
    await chiedi(page, 'e che tempo fa domani');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'domani piove' })).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#stopBtn')).toBeHidden({ timeout: 10_000 });
    const chiamate = await app.evaluate(() => globalThis.__messaggi.map((m) => JSON.stringify(m)));
    expect(chiamate).toHaveLength(2);
    expect(chiamate[0]).toContain('e poi dimmi che ore sono');
    expect(chiamate[1]).toContain('e che tempo fa domani');
    await expect(page.locator('.dash-bubble-user.dash-bubble-attesa')).toHaveCount(0);
    await expect(page.locator('#input')).toHaveValue('');
  } finally {
    await rete(app);
    await ripristina(app);
  }
});

test('il comando nel recinto di codice con una frase di lavoro: la risposta al seguito è quella che resta nella bolla', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  try {
    await cambiLenti(app);
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    await configureModel(app);
    await copione(app, [{ testo: '```json\n' + TIMER('Metto il timer.') + '\n```' }, { testo: 'Timer messo, e sono le cinque.' }]);
    const page = await openTab('filo://newtab/');
    await chiedi(page, 'metti un timer di due minuti');
    await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 5_000 });
    await chiedi(page, 'e poi dimmi che ore sono');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'sono le cinque' })).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#stopBtn')).toBeHidden({ timeout: 10_000 });
    await expect(page.locator('.dash-bubble-filo').last()).not.toContainText('{');
    expect(await timerPasta(page)).toBe(1);
    const chiamate = await app.evaluate(() => globalThis.__messaggi.map((m) => JSON.stringify(m)));
    expect(chiamate).toHaveLength(2);
    await page.screenshot({ path: 'tests/.shots/verifica-2173.1-recinto.png' });
  } finally {
    await rete(app);
    await ripristina(app);
  }
});
