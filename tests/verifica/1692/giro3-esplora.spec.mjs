// Verifica #1692 giro 3: esplorazione (si cancella prima del verdetto).
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { campoRicerca } from '../../helpers/tastiHome.mjs';

const GIA_QUI = [
  { toolCalls: [{ id: 'h1', name: 'COMANDO_FINESTRA', arguments: '{"comando":"home"}' }] },
  { text: 'Sei già qui, nella home.' },
];
const chatDi = (app, testo) => app.evaluate(async (_e, t) => (await globalThis.SN_IL_FILO.chats())
  .filter((c) => !c.app && c.messages.some((m) => m.text === t)).map((c) => ({ id: c.id, finita: !!c.finita })), testo);

async function chatDellEditor(app, { id, ts, messaggi, soggetto = 'tesi' }) {
  await app.evaluate(async (_e, { id: chat, ts: quando, messaggi: ms, soggetto: sogg }) => {
    const T = globalThis.SN_FILO_EVENTI.TIPI;
    await globalThis.SN_IL_FILO.transazione(async (t) => {
      const passo = (k) => new Date(Date.parse(quando) + k * 1000).toISOString();
      await t.scrivi([
        t.evento(T.CHAT_APERTA, { chat, app: 'editor', rif: `doc-${chat}`, soggetto: sogg }, { autore: 'utente', ts: passo(0) }),
        t.evento(T.CHAT_TITOLO, { chat, title: `Editor su ${sogg}`, kind: globalThis.SN_CHAT_ARCHIVE.KIND_TALK, soggetto: sogg }, { autore: 'filo', ts: passo(0) }),
        ...ms.map((m, k) => t.evento(T.MESSAGGIO, {
          chat, msg: { role: m.role, text: m.text, ...(m.role === 'filo' ? { esterno: globalThis.SN_CONVERSAZIONI_APP.ESTERNO.editor } : {}) },
        }, { autore: m.role === 'user' ? 'utente' : 'filo', ts: passo(k + 1) })),
      ]);
    });
    globalThis.__filoHandlers.broadcastToFiloPages({ type: globalThis.SN_MSG.MSG.FILO_RIGHE_APP_CAMBIATE });
  }, { id, ts, messaggi, soggetto });
}

async function davanti(shell, page, i) {
  await shell.evaluate(async (k) => {
    const s = await window.filoShell.tabs.snapshot();
    const t = s.tabs.filter((x) => String(x.url).startsWith('filo://newtab'))[k];
    await window.filoShell.tabs.activate(t.id);
  }, i);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

test('P1 chiusa in una scheda, la seconda scheda che la mostra non la continua', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const prima = await home(app);
  const seconda = await openTab('filo://newtab/');
  await expect(seconda.locator('#input')).toBeVisible();
  await modelloFinto(app, [...GIA_QUI, { text: 'Risposta nuova.' }]);
  await davanti(shell, prima, 0);
  await chiedi(prima, 'portami alla home');
  await expect(prima.locator('.dash-bubble-filo', { hasText: 'Sei già qui' })).toBeVisible({ timeout: 10_000 });
  await davanti(shell, seconda, 1);
  await expect(seconda.locator('#bubbles .dash-bubble-filo', { hasText: 'Sei già qui' })).toBeVisible({ timeout: 10_000 });
  await davanti(shell, prima, 0);
  await prima.locator('.dash-action-btn', { hasText: 'Chiudi la conversazione' }).click();
  const [chiusa] = await chatDi(app, 'portami alla home');
  await expect.poll(async () => (await chatDi(app, 'portami alla home'))[0].finita).toBe(true);
  await davanti(shell, seconda, 1);
  await chiedi(seconda, 'domanda dopo la chiusura');
  await expect(seconda.locator('.dash-bubble-filo', { hasText: 'Risposta nuova.' })).toBeVisible({ timeout: 10_000 });
  const dopo = await chatDi(app, 'domanda dopo la chiusura');
  console.log('P1 chiusa', JSON.stringify(chiusa), 'dopo', JSON.stringify(dopo));
  expect(dopo[0].id).not.toBe(chiusa.id);
  await ripristina(app);
});

test('P2 dopo /clear la home mostra le stesse righe che ricaricata', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await modelloFinto(app, [{ text: 'Ciao, dimmi pure.' }]);
  await chiedi(page, 'ciao Filo');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ciao, dimmi pure.' })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await chatDellEditor(app, {
    id: 'editor-adesso', ts: new Date().toISOString(),
    messaggi: [{ role: 'user', text: 'Accorcio i licheni?' }, { role: 'filo', text: 'Sì, di metà.' }],
  });
  await expect(page.locator('#bubbles .dash-riga-app')).toHaveCount(1, { timeout: 10_000 });
  const righe = () => page.locator('#bubbles').evaluate((b) => [...b.querySelectorAll('.dash-bubble, .dash-riga-app')]
    .filter((x) => x.offsetParent !== null).map((x) => (x.classList.contains('dash-riga-app')
      ? `riga:${x.querySelector('.dash-riga-app-testo').textContent}` : `bolla:${x.textContent.trim().slice(0, 40)}`)));
  await page.locator('#input').fill('/clear');
  await page.locator('#input').press('Enter');
  await expect(page.locator('#input')).toHaveValue('');
  await page.waitForTimeout(1500);
  const dopoClear = await righe();
  await page.reload();
  await expect(page.locator('#input')).toBeVisible();
  await page.waitForTimeout(2500);
  const ricaricata = await righe();
  console.log('P2 clear', JSON.stringify(dopoClear), 'reload', JSON.stringify(ricaricata));
  expect(ricaricata).toEqual(dopoClear);
  await ripristina(app);
});

test('P3 scambio lungo dell’Editor aperto dalla sua riga in una home con una conversazione: una barra sola', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await modelloFinto(app, [{ text: 'Ciao, dimmi pure.' }]);
  await chiedi(page, 'ciao Filo');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ciao, dimmi pure.' })).toBeVisible({ timeout: 10_000 });
  await chatDellEditor(app, {
    id: 'editor-lungo', ts: new Date().toISOString(),
    messaggi: Array.from({ length: 30 }, (_, k) => ({ role: k % 2 ? 'filo' : 'user', text: `Messaggio ${k}: ${'parole sul capitolo dei licheni '.repeat(6)}` })),
  });
  const riga = page.locator('#bubbles .dash-riga-app[data-chat="editor-lungo"]');
  await expect(riga).toBeVisible({ timeout: 10_000 });
  await riga.locator('.dash-riga-app-testa').click();
  await expect(riga).toHaveClass(/dash-riga-app-aperta/);
  await page.waitForTimeout(800);
  const scorrono = await page.evaluate(() => [...document.querySelectorAll('body *')].filter((el) => {
    const s = getComputedStyle(el);
    return /(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 1 && el.offsetParent !== null;
  }).map((el) => el.id || el.className));
  console.log('P3 scorrono', JSON.stringify(scorrono));
  mkdirSync('tests/.shots', { recursive: true });
  await page.screenshot({ path: 'tests/.shots/1692-g3-riga-lunga.png' });
  expect(scorrono).toHaveLength(1);
  await ripristina(app);
});

test('P4 «Copia il testo» di un messaggio dell’Editor trovato con la ricerca copia il messaggio intero', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  const lungo = ['Inizio della risposta sui licheni.', ...Array.from({ length: 12 }, (_, k) => `Riga di mezzo ${k} con dettagli sul capitolo.`), 'Fine con la parola zafferano.'].join(' ');
  await chatDellEditor(app, {
    id: 'editor-copia', ts: new Date(Date.now() - 3600000).toISOString(),
    messaggi: [{ role: 'user', text: 'Che ne pensi?' }, { role: 'filo', text: lungo }],
  });
  await (await campoRicerca(page)).fill('zafferano');
  const trovato = page.locator('#cercaRisultati .dash-cerca-msg').first();
  await expect(trovato).toBeVisible({ timeout: 10_000 });
  await trovato.click({ button: 'right' });
  await menuDi(page).voce('Copia il testo').click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(lungo);
});

test('P6 «Copia il testo» su una conversazione nascosta copia il primo messaggio intero', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  const lungo = ['Inizio della domanda sulle orche.', ...Array.from({ length: 12 }, (_, k) => `Riga di mezzo ${k} sul branco.`), 'Fine con la parola zafferano.'].join(' ');
  await app.evaluate(async (_e, t) => {
    await globalThis.SN_FILO_CHATS.append('c-orche', { role: 'user', text: t });
    await globalThis.SN_FILO_CHATS.append('c-orche', { role: 'filo', text: 'Risposta breve.' });
    return globalThis.SN_EXECUTE_FILO_ACTION({ type: 'TOGLI_CHAT', id: 'c-orche' });
  }, lungo);
  const campo = await campoRicerca(page);
  await expect(campo).toBeVisible({ timeout: 15_000 });
  await campo.evaluate((el) => {
    const v = (window.SN_VOCI_PAGINA || []).flatMap((f) => f(el) || []).find((x) => x.label === 'Mostra le conversazioni nascoste');
    v.onClick();
  });
  const voce = page.locator('#cercaRisultati .dash-cerca-nascosta').first();
  await expect(voce).toBeVisible({ timeout: 10_000 });
  await voce.click({ button: 'right' });
  await menuDi(page).voce('Copia il testo').click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(lungo);
});

test('P5 «Chiudi la conversazione» con la tastiera: la bozza resta e si scrive ancora nella casella', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await modelloFinto(app, GIA_QUI);
  await chiedi(page, 'portami alla home');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Sei già qui' })).toBeVisible({ timeout: 10_000 });
  await page.locator('#input').fill('bozza');
  const btn = page.locator('.dash-action-btn', { hasText: 'Chiudi la conversazione' });
  await btn.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.dash-action-btn', { hasText: 'Conversazione chiusa' })).toBeVisible();
  await page.keyboard.type(' e altro');
  await expect(page.locator('#input')).toHaveValue('bozza e altro');
  await ripristina(app);
});

test('P7 la bozza tenuta dopo la chiusura, mandata, apre una conversazione nuova', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await modelloFinto(app, [...GIA_QUI, { text: 'Domani sole.' }]);
  await chiedi(page, 'portami alla home');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Sei già qui' })).toBeVisible({ timeout: 10_000 });
  await page.locator('#input').fill('e domani che tempo fa?');
  await page.locator('.dash-action-btn', { hasText: 'Chiudi la conversazione' }).click();
  await page.locator('#input').press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Domani sole.' })).toBeVisible({ timeout: 10_000 });
  const [chiusa] = await chatDi(app, 'portami alla home');
  const [nuova] = await chatDi(app, 'e domani che tempo fa?');
  expect(nuova.id).not.toBe(chiusa.id);
  await ripristina(app);
});
