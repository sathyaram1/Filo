// Esplorazione del giro 6 di #1692: porte non coperte dalle prove del ramo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const GIA_QUI = [
  { toolCalls: [{ id: 'h1', name: 'COMANDO_FINESTRA', arguments: '{"comando":"home"}' }] },
  { text: 'Sei già qui, nella home.' },
];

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

const ultimaCon = async (app, domanda) => JSON.stringify((await chiamateAlModello(app)).filter((c) => JSON.stringify(c).includes(domanda)).at(-1) || []);

test('P2 «Torna alla home» lascia la bozza nella casella', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await modelloFinto(app, GIA_QUI);
  await chiedi(page, 'portami alla home');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Sei già qui' })).toBeVisible({ timeout: 10_000 });
  const torna = page.locator('.dash-action-btn', { hasText: 'Torna alla home' });
  const quanti = await torna.count();
  console.log('Torna alla home presente:', quanti);
  test.skip(quanti === 0, 'nessun tasto Torna alla home');
  await page.locator('#input').fill('bozza da tenere');
  await torna.first().click();
  await page.waitForTimeout(800);
  await expect(page.locator('#input')).toHaveValue('bozza da tenere');
  await ripristina(app);
});

test('P3 uno scambio aperto nella prima home non arriva al modello da una seconda home', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await homeIntera(app);
  const prima = await home(app);
  await chatDellEditor(app, { id: 'editor-p3', ts: new Date(Date.now() - 10 * 86400000).toISOString(), messaggi: [{ role: 'user', text: 'E i licheni?' }, { role: 'filo', text: 'Da accorciare.' }] });
  await prima.reload();
  await expect(prima.locator('#input')).toBeVisible();
  await prima.locator('#bubbles .dash-riga-app[data-chat="editor-p3"] .dash-riga-app-testa').click();
  await expect(prima.locator('#bubbles .dash-riga-app[data-chat="editor-p3"]')).toHaveClass(/dash-riga-app-aperta/);
  const seconda = await openTab('filo://newtab/');
  await expect(seconda.locator('#input')).toBeVisible();
  await davanti(shell, seconda, 1);
  await modelloFinto(app, [{ text: 'Risposta della seconda.' }]);
  await chiedi(seconda, 'domanda dalla seconda scheda');
  await expect(seconda.locator('.dash-bubble-filo', { hasText: 'Risposta della seconda.' })).toBeVisible({ timeout: 10_000 });
  const aperta = await seconda.locator('#bubbles .dash-riga-app[data-chat="editor-p3"]').evaluate((x) => x.classList.contains('dash-riga-app-aperta')).catch(() => 'assente');
  console.log('nella seconda lo scambio è aperto?', aperta);
  expect(await ultimaCon(app, 'domanda dalla seconda scheda')).not.toContain('editor-p3');
  await ripristina(app);
});

test('P4 scambio richiuso, turno fallito subito: al turno dopo lo scambio non torna', async ({ app }) => {
  test.setTimeout(90_000);
  await homeIntera(app);
  const page = await home(app);
  await chatDellEditor(app, { id: 'editor-p4', ts: new Date(Date.now() - 10 * 86400000).toISOString(), messaggi: [{ role: 'user', text: 'E i licheni?' }, { role: 'filo', text: 'Da accorciare.' }] });
  await page.reload();
  await expect(page.locator('#input')).toBeVisible();
  const testa = page.locator('#bubbles .dash-riga-app[data-chat="editor-p4"] .dash-riga-app-testa');
  await testa.click();
  await modelloFinto(app, [{ text: 'Parlavate dei licheni.' }]);
  await chiedi(page, 'riassumi');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Parlavate dei licheni.' })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  expect(await ultimaCon(app, 'riassumi')).toContain('editor-p4');
  await testa.click();
  await expect(page.locator('#bubbles .dash-riga-app[data-chat="editor-p4"]')).not.toHaveClass(/dash-riga-app-aperta/);
  // Il turno dopo la chiusura fallisce subito.
  await app.evaluate(() => {
    globalThis.__chatFinta_calls = globalThis.__chatFinta_calls || [];
    const prima = globalThis.SN_PROVIDERS.streamCompleteWithFallback;
    let fallito = false;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async (a) => {
      if (!fallito) { fallito = true; globalThis.__chatFinta_calls.push(JSON.parse(JSON.stringify(a.messages))); const e = new Error('HTTP 402: insufficient credits'); e.status = 402; throw e; }
      return prima(a);
    };
  });
  await chiedi(page, 'turno che fallisce');
  await page.waitForTimeout(3000);
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 15_000 });
  await modelloFinto(app, [{ text: 'Eccomi di nuovo.' }]);
  await chiedi(page, 'turno dopo il fallimento');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccomi di nuovo.' })).toBeVisible({ timeout: 10_000 });
  expect(await ultimaCon(app, 'turno dopo il fallimento')).not.toContain('editor-p4');
  await ripristina(app);
});

test('P5 scambio aperto dalla Cronologia (indirizzo), poi «Chiudi la conversazione»: esce dal contesto', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await home(app);
  const id = 'editor-p5';
  await chatDellEditor(app, { id, ts: new Date(Date.now() - 10 * 86400000).toISOString(), messaggi: [{ role: 'user', text: 'E i licheni?' }, { role: 'filo', text: 'Da accorciare.' }] });
  const page = await openTab(`filo://dashboard/dashboard.html?chat=${id}`);
  await expect(page.locator('.dash-riga-app-msg-filo', { hasText: 'Da accorciare.' })).toBeVisible({ timeout: 10_000 });
  await modelloFinto(app, GIA_QUI);
  await chiedi(page, 'portami alla home');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Sei già qui' })).toBeVisible({ timeout: 10_000 });
  expect(await ultimaCon(app, 'portami alla home')).toContain(id);
  await page.locator('.dash-action-btn', { hasText: 'Chiudi la conversazione' }).last().click();
  await expect(page.locator('.dash-action-btn', { hasText: 'Conversazione chiusa' }).last()).toBeVisible();
  const visibile = await page.locator('.dash-riga-app-msg-filo', { hasText: 'Da accorciare.' }).isVisible();
  console.log('scambio ancora visibile dopo la chiusura?', visibile);
  await modelloFinto(app, [{ text: 'Parliamo di muschi.' }]);
  await chiedi(page, 'domanda nuova p5');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Parliamo di muschi.' })).toBeVisible({ timeout: 10_000 });
  const ctx = await ultimaCon(app, 'domanda nuova p5');
  console.log('dopo la chiusura contiene lo scambio?', ctx.includes(id), 'visibile?', visibile);
  if (!visibile) expect(ctx).not.toContain(id);
  await ripristina(app);
});

test('P6 chiudere la conversazione in una scheda non tocca la bozza dell’altra', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const prima = await home(app);
  const seconda = await openTab('filo://newtab/');
  await expect(seconda.locator('#input')).toBeVisible();
  await davanti(shell, prima, 0);
  await modelloFinto(app, GIA_QUI);
  await chiedi(prima, 'portami alla home');
  await expect(prima.locator('.dash-bubble-filo', { hasText: 'Sei già qui' })).toBeVisible({ timeout: 10_000 });
  await seconda.locator('#input').fill('bozza della seconda');
  await prima.locator('.dash-action-btn', { hasText: 'Chiudi la conversazione' }).click();
  await expect(prima.locator('.dash-action-btn', { hasText: 'Conversazione chiusa' })).toBeVisible();
  await davanti(shell, seconda, 1);
  await seconda.waitForTimeout(1500);
  await expect(seconda.locator('#input')).toHaveValue('bozza della seconda');
  await ripristina(app);
});

test('P11 dopo /clear la home mostra le stesse righe che mostra ricaricata', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await modelloFinto(app, [{ text: 'Ciao, dimmi pure.' }]);
  await chiedi(page, 'ciao Filo');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ciao, dimmi pure.' })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await chatDellEditor(app, { id: 'editor-adesso', ts: new Date().toISOString(), messaggi: [{ role: 'user', text: 'Accorcio i licheni?' }, { role: 'filo', text: 'Sì, di metà.' }] });
  await expect(page.locator('#bubbles .dash-riga-app')).toHaveCount(1, { timeout: 10_000 });
  const righe = () => page.locator('#bubbles').evaluate((b) => [...b.querySelectorAll('.dash-bubble, .dash-riga-app')]
    .filter((x) => x.offsetParent !== null).map((x) => (x.classList.contains('dash-riga-app')
      ? `riga:${x.querySelector('.dash-riga-app-testo').textContent}` : `bolla:${x.textContent.trim().slice(0, 40)}`)));
  await page.locator('#input').fill('/clear');
  await page.locator('#input').press('Enter');
  await expect(page.locator('#input')).toHaveValue('');
  const dopo = await righe();
  console.log('dopo /clear', JSON.stringify(dopo));
  await page.reload();
  await expect(page.locator('#input')).toBeVisible();
  await page.waitForTimeout(2000);
  const ricaricata = await righe();
  console.log('ricaricata', JSON.stringify(ricaricata));
  expect(ricaricata).toEqual(dopo);
  await ripristina(app);
});

const chatDi = (app, testo) => app.evaluate(async (_e, t) => (await globalThis.SN_IL_FILO.chats())
  .filter((c) => !c.app && c.messages.some((m) => m.text === t)).map((c) => c.id), testo);

test('P8 chiusa la conversazione nella prima home, la seconda non la continua', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const prima = await home(app);
  const seconda = await openTab('filo://newtab/');
  await expect(seconda.locator('#input')).toBeVisible();
  await davanti(shell, prima, 0);
  await modelloFinto(app, [...GIA_QUI, { text: 'Nuova risposta.' }]);
  await chiedi(prima, 'portami alla home');
  await expect(prima.locator('.dash-bubble-filo', { hasText: 'Sei già qui' })).toBeVisible({ timeout: 10_000 });
  await prima.locator('.dash-action-btn', { hasText: 'Chiudi la conversazione' }).click();
  await expect(prima.locator('.dash-action-btn', { hasText: 'Conversazione chiusa' })).toBeVisible();
  const [chiusa] = await chatDi(app, 'portami alla home');
  await davanti(shell, seconda, 1);
  await seconda.waitForTimeout(1000);
  await chiedi(seconda, 'domanda dopo la chiusura');
  await expect(seconda.locator('.dash-bubble-filo', { hasText: 'Nuova risposta.' })).toBeVisible({ timeout: 10_000 });
  const dove = await chatDi(app, 'domanda dopo la chiusura');
  console.log('chiusa', chiusa, 'nuova in', JSON.stringify(dove));
  expect(dove).not.toContain(chiusa);
  await ripristina(app);
});

test('P9 riaperta una vecchia nella seconda, la prima continua la sua', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await app.evaluate(async () => {
    const v = Date.now() - 10 * 86400000;
    await globalThis.SN_FILO_CHATS.append('chat-licheni', { role: 'user', text: 'parlami dei licheni', ts: new Date(v).toISOString() });
    await globalThis.SN_FILO_CHATS.append('chat-licheni', { role: 'filo', text: 'Sono funghi e alghe insieme.', ts: new Date(v + 1000).toISOString() });
  });
  const prima = await home(app);
  await prima.reload();
  await expect(prima.locator('#input')).toBeVisible();
  await modelloFinto(app, [{ text: 'Le orche cacciano in gruppo.' }, { text: 'Crescono piano.' }, { text: 'Anche i delfini.' }]);
  await davanti(shell, prima, 0);
  await chiedi(prima, 'come cacciano le orche?');
  await expect(prima.locator('.dash-bubble-filo', { hasText: 'Le orche cacciano' })).toBeVisible({ timeout: 10_000 });
  await expect(prima.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  const [orche] = await chatDi(app, 'come cacciano le orche?');
  const riaperta = await openTab('filo://newtab/?chat=chat-licheni');
  await expect(riaperta.locator('#input')).toBeVisible();
  await davanti(shell, riaperta, 1);
  await chiedi(riaperta, 'e quanto crescono?');
  await expect(riaperta.locator('.dash-bubble-filo', { hasText: 'Crescono piano.' })).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => chatDi(app, 'e quanto crescono?')).toEqual(['chat-licheni']);
  test.fail(true, 'atteso: il resto è il disegno a filo unico');
  await davanti(shell, prima, 0);
  await prima.waitForTimeout(3000);
  console.log('prima mostra', JSON.stringify(await prima.locator('#bubbles').evaluate((b) => [...b.querySelectorAll('.dash-bubble')].filter((x) => x.offsetParent !== null).map((x) => x.textContent.trim().slice(0, 40)))));
  await chiedi(prima, 'e i delfini?');
  await expect(prima.locator('.dash-bubble-filo', { hasText: 'Anche i delfini' })).toBeVisible({ timeout: 10_000 });
  const dove = await chatDi(app, 'e i delfini?');
  console.log('orche', orche, 'delfini in', JSON.stringify(dove));
  expect(dove).toEqual([orche]);
  await ripristina(app);
});

