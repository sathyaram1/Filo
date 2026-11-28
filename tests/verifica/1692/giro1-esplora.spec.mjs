// #1692 giro 1: le strade vicine a quelle provate dal lavoro (filo unico dopo una chiusura, bozza che diventa il primo
// messaggio, /clear come /home, conversazione di un'altra app vecchia dietro tante altre).
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const GIA_QUI = [
  { toolCalls: [{ id: 'h1', name: 'COMANDO_FINESTRA', arguments: '{"comando":"home"}' }] },
  { text: 'Sei già qui, nella home.' },
];
const chatDi = (app, testo) => app.evaluate(async (_e, t) => (await globalThis.SN_IL_FILO.chats())
  .filter((c) => !c.app && c.messages.some((m) => m.text === t)).map((c) => c.id), testo);
const finita = (app, id) => app.evaluate(async (_e, x) => !!(await globalThis.SN_IL_FILO.chats()).find((c) => c.id === x)?.finita, id);

async function chatDiApp(app, { id, ts, messaggi, nome = 'editor' }) {
  await app.evaluate(async (_e, { id: chat, ts: quando, messaggi: ms, nome: n }) => {
    const T = globalThis.SN_FILO_EVENTI.TIPI;
    await globalThis.SN_IL_FILO.transazione(async (t) => {
      const passo = (k) => new Date(Date.parse(quando) + k * 1000).toISOString();
      await t.scrivi([
        t.evento(T.CHAT_APERTA, { chat, app: n, rif: `rif-${chat}`, soggetto: 'licheni' }, { autore: 'utente', ts: passo(0) }),
        t.evento(T.CHAT_TITOLO, { chat, title: `${n} sui licheni`, kind: globalThis.SN_CHAT_ARCHIVE.KIND_TALK, soggetto: 'licheni' }, { autore: 'filo', ts: passo(0) }),
        ...ms.map((m, k) => t.evento(T.MESSAGGIO, {
          chat, msg: { role: m.role, text: m.text, ...(m.role === 'filo' ? { esterno: globalThis.SN_CONVERSAZIONI_APP.ESTERNO[n] } : {}) },
        }, { autore: m.role === 'user' ? 'utente' : 'filo', ts: passo(k + 1) })),
      ]);
    });
    globalThis.__filoHandlers.broadcastToFiloPages({ type: globalThis.SN_MSG.MSG.FILO_RIGHE_APP_CAMBIATE });
  }, { id, ts, messaggi, nome });
}

async function davanti(shell, page, i) {
  await shell.evaluate(async (k) => {
    const s = await window.filoShell.tabs.snapshot();
    const t = s.tabs.filter((x) => String(x.url).startsWith('filo://newtab'))[k];
    await window.filoShell.tabs.activate(t.id);
  }, i);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

test('chiusa in una home e ricominciata lì, l’altra home continua la conversazione nuova, non una terza', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const prima = await home(app);
  const seconda = await openTab('filo://newtab/');
  await expect(seconda.locator('#input')).toBeVisible();
  await modelloFinto(app, [...GIA_QUI, { text: 'Le orche cacciano in gruppo.' }, { text: 'Le balene filtrano il krill.' }]);

  await davanti(shell, prima, 0);
  await chiedi(prima, 'portami alla home');
  await expect(prima.locator('.dash-bubble-filo', { hasText: 'Sei già qui' })).toBeVisible({ timeout: 10_000 });
  await prima.locator('.dash-action-btn', { hasText: 'Chiudi la conversazione' }).click();
  const [chiusa] = await chatDi(app, 'portami alla home');
  await expect.poll(() => finita(app, chiusa)).toBe(true);
  await chiedi(prima, 'come cacciano le orche?');
  await expect(prima.locator('.dash-bubble-filo', { hasText: 'Le orche cacciano' })).toBeVisible({ timeout: 10_000 });
  await expect(prima.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  const [orche] = await chatDi(app, 'come cacciano le orche?');
  expect(orche).not.toBe(chiusa);

  await davanti(shell, seconda, 1);
  await expect(seconda.locator('#bubbles .dash-bubble-filo', { hasText: 'Le orche cacciano' })).toBeVisible({ timeout: 10_000 });
  await chiedi(seconda, 'e le balene?');
  await expect(seconda.locator('.dash-bubble-filo', { hasText: 'Le balene filtrano' })).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => chatDi(app, 'e le balene?')).toEqual([orche]);
  await ripristina(app);
});

test('la bozza rimasta dopo la chiusura, mandata, è il primo messaggio di una conversazione nuova', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await modelloFinto(app, [...GIA_QUI, { text: 'Domani sole.' }]);
  await chiedi(page, 'portami alla home');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Sei già qui' })).toBeVisible({ timeout: 10_000 });
  await page.locator('#input').fill('e domani che tempo fa?');
  await page.locator('.dash-action-btn', { hasText: 'Chiudi la conversazione' }).click();
  const [chiusa] = await chatDi(app, 'portami alla home');
  await expect.poll(() => finita(app, chiusa)).toBe(true);
  await page.locator('.dash-action-btn', { hasText: 'Conversazione chiusa' }).click({ force: true });
  await expect(page.locator('#input')).toBeFocused();
  await expect(page.locator('#input')).toHaveValue('e domani che tempo fa?');
  await page.locator('#input').press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Domani sole.' })).toBeVisible({ timeout: 10_000 });
  const dove = await chatDi(app, 'e domani che tempo fa?');
  expect(dove).toHaveLength(1);
  expect(dove[0]).not.toBe(chiusa);
  const primo = await app.evaluate(async (_e, id) => (await globalThis.SN_IL_FILO.chats()).find((c) => c.id === id).messages[0].text, dove[0]);
  expect(primo).toBe('e domani che tempo fa?');
  await ripristina(app);
});

test('dopo /clear la home mostra le stesse righe che mostra ricaricata', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await modelloFinto(app, [{ text: 'Ciao, dimmi pure.' }]);
  await chiedi(page, 'ciao Filo');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ciao, dimmi pure.' })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await chatDiApp(app, { id: 'editor-adesso', ts: new Date().toISOString(), messaggi: [{ role: 'user', text: 'Accorcio i licheni?' }, { role: 'filo', text: 'Sì, di metà.' }] });
  await expect(page.locator('#bubbles .dash-riga-app')).toHaveCount(1, { timeout: 10_000 });
  const righe = () => page.locator('#bubbles').evaluate((b) => [...b.querySelectorAll('.dash-bubble, .dash-riga-app')]
    .filter((x) => x.offsetParent !== null).map((x) => (x.classList.contains('dash-riga-app')
      ? `riga:${x.querySelector('.dash-riga-app-testo').textContent}` : `bolla:${x.textContent.trim().slice(0, 40)}`)));
  await page.locator('#input').fill('/clear');
  await page.locator('#input').press('Enter');
  await expect(page.locator('#input')).toHaveValue('');
  await page.waitForTimeout(800);
  const dopo = await righe();
  await page.reload();
  await expect(page.locator('#input')).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await righe()).toEqual(dopo);
  await ripristina(app);
});

test('uno scambio lungo dell’Editor aperto in fondo a una conversazione della home scorre con una barra sola', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await modelloFinto(app, [{ text: 'Ciao, dimmi pure.' }]);
  await chiedi(page, 'ciao Filo');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ciao, dimmi pure.' })).toBeVisible({ timeout: 10_000 });
  await chatDiApp(app, {
    id: 'editor-lungo-in-fondo', ts: new Date().toISOString(),
    messaggi: Array.from({ length: 30 }, (_, k) => ({ role: k % 2 ? 'filo' : 'user', text: `Messaggio ${k}: ${'parole sul capitolo dei licheni '.repeat(6)}` })),
  });
  await expect(page.locator('#bubbles .dash-riga-app')).toHaveCount(1, { timeout: 10_000 });
  await page.locator('#bubbles .dash-riga-app-testa').click();
  await expect(page.locator('.dash-riga-app-msg').first()).toBeVisible({ timeout: 10_000 });
  const scorrono = () => page.evaluate(() => [...document.querySelectorAll('body *')].filter((el) => {
    const s = getComputedStyle(el);
    return /(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 1 && el.offsetParent !== null;
  }).map((el) => el.id || el.className));
  expect(await scorrono()).toHaveLength(1);
  await page.screenshot({ path: 'tests/.shots/1692-v-riga-lunga-in-fondo.png' });
  await ripristina(app);
});

for (const nome of ['aiuto', 'mazzi']) {
  test(`la conversazione ${nome} di quaranta giorni fa, dietro molte altre, riaperta arriva al modello`, async ({ app, openTab }) => {
    test.setTimeout(90_000);
    await home(app);
    const id = `${nome}-quaranta-giorni`;
    await chatDiApp(app, {
      id, nome, ts: new Date(Date.now() - 40 * 86400000).toISOString(),
      messaggi: [{ role: 'user', text: 'Cosa ne pensi del capitolo sui licheni?' }, { role: 'filo', text: 'Va accorciato di metà, il tono regge.' }],
    });
    // Molte conversazioni dopo, lunghe abbastanza da riempire il contesto.
    await app.evaluate(async () => {
      const lungo = 'parole di riempimento sul giardino e sulle piante grasse '.repeat(60);
      for (let k = 0; k < 40; k++) {
        await globalThis.SN_FILO_CHATS.append(`riempi-${k}`, { role: 'user', text: `domanda ${k} ${lungo}` });
        await globalThis.SN_FILO_CHATS.append(`riempi-${k}`, { role: 'filo', text: `risposta ${k} ${lungo}` });
      }
    });
    const riaperta = await openTab(`filo://dashboard/dashboard.html?chat=${id}`);
    await expect(riaperta.locator('.dash-riga-app-msg-filo', { hasText: 'Va accorciato di metà' })).toBeVisible({ timeout: 10_000 });
    await modelloFinto(app, [{ text: 'Parlavate del capitolo sui licheni.' }]);
    await chiedi(riaperta, 'riassumimi questa conversazione');
    await expect(riaperta.locator('.dash-bubble-filo', { hasText: 'Parlavate del capitolo' })).toBeVisible({ timeout: 15_000 });
    const mandato = JSON.stringify((await chiamateAlModello(app))[0] || []);
    expect(mandato.includes(id) || mandato.includes('Va accorciato di metà'), 'la conversazione o il suo riferimento').toBe(true);
    await ripristina(app);
  });
}
